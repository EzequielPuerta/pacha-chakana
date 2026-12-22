import { describe, expect, it } from 'vitest';
import { AuthorizerSystem, createPacha, definePlugin } from '@pacha-cms/core';
import { memoryCollections } from '@pacha-cms/core/collections/memory';
import {
	BuiltInRoleError,
	DuplicateRoleError,
	InvalidRoleError,
	RoleInUseError,
	UnknownPermissionError
} from '../src/lib/errors.js';
import { createChakana } from '../src/lib/server/index.js';
import {
	RoleSystemImplementation,
	TenantSystemImplementation,
	UserSystemImplementation
} from '../src/lib/server/systems/index.js';
import { engines } from './engines.js';

const BUILT_IN = [
	{ key: 'boss', label: 'Boss', permissions: ['*'] },
	{ key: 'reader', label: 'Reader', permissions: ['posts.read'] }
];
const KNOWN = ['posts.read', 'posts.write', 'chakana.users.manage'];

for (const [engine, open] of Object.entries(engines)) {
	describe(`roles system (${engine})`, () => {
		async function build() {
			const { collections, cleanup } = await open();
			const users = new UserSystemImplementation(collections);
			const tenants = new TenantSystemImplementation(collections);
			const roles = new RoleSystemImplementation(collections, {
				builtIn: BUILT_IN,
				knownPermissions: () => KNOWN,
				users,
				tenants
			});
			return { collections, cleanup, users, tenants, roles };
		}

		it('lists the built-in roles first, in order, then the custom ones by name', async () => {
			const { roles, cleanup } = await build();
			await roles.create({ key: 'zed', label: 'Zed', permissions: [] });
			await roles.create({ key: 'ana', label: 'Ana', permissions: ['posts.write'] });
			expect((await roles.list()).map((r) => [r.key, r.builtIn])).toEqual([
				['boss', true],
				['reader', true],
				['ana', false],
				['zed', false]
			]);
			expect(await roles.get('reader')).toMatchObject({ label: 'Reader', builtIn: true });
			expect(await roles.get('ana')).toEqual({
				key: 'ana',
				label: 'Ana',
				permissions: ['posts.write'],
				builtIn: false
			});
			expect(await roles.get('nope')).toBeNull();
			await cleanup?.();
		});

		it('creates a role from permissions that exist, once each, and refuses anything else with a reason', async () => {
			const { roles, cleanup } = await build();
			const role = await roles.create({
				key: ' editor ',
				label: ' Editor ',
				permissions: ['posts.read', 'posts.write', 'posts.read']
			});
			expect(role).toEqual({
				key: 'editor',
				label: 'Editor',
				permissions: ['posts.read', 'posts.write'],
				builtIn: false
			});
			await expect(
				roles.create({ key: 'editor', label: 'Again', permissions: [] })
			).rejects.toBeInstanceOf(DuplicateRoleError);
			await expect(
				roles.create({ key: 'boss', label: 'Pretender', permissions: [] })
			).rejects.toBeInstanceOf(DuplicateRoleError);
			for (const key of ['', 'Has Space', '9lives', 'UPPER', 'a.b'])
				await expect(roles.create({ key, label: 'X', permissions: [] })).rejects.toBeInstanceOf(
					InvalidRoleError
				);
			await expect(
				roles.create({ key: 'noname', label: '   ', permissions: [] })
			).rejects.toBeInstanceOf(InvalidRoleError);
			await expect(
				roles.create({ key: 'typo', label: 'T', permissions: ['posts.writ'] })
			).rejects.toThrow('Unknown permission "posts.writ". Did you mean "posts.write"?');
			await expect(
				roles.create({ key: 'star', label: 'S', permissions: ['*'] })
			).rejects.toBeInstanceOf(UnknownPermissionError);
			expect(await roles.get('typo')).toBeNull();
			await cleanup?.();
		});

		it('updates a custom role, applies it at once, and leaves built-in roles alone', async () => {
			const { roles, cleanup } = await build();
			await roles.create({ key: 'editor', label: 'Editor', permissions: ['posts.read'] });
			expect(
				await roles.update('editor', {
					label: 'Redactor',
					permissions: ['posts.read', 'posts.write']
				})
			).toMatchObject({ label: 'Redactor', permissions: ['posts.read', 'posts.write'] });
			expect(await roles.update('editor', { label: 'Solo nombre' })).toMatchObject({
				label: 'Solo nombre',
				permissions: ['posts.read', 'posts.write']
			});
			expect((await roles.permissionsOf(['editor'])).sort()).toEqual(['posts.read', 'posts.write']);
			await expect(roles.update('editor', { permissions: ['nope'] })).rejects.toBeInstanceOf(
				UnknownPermissionError
			);
			await expect(roles.update('editor', { label: ' ' })).rejects.toBeInstanceOf(InvalidRoleError);
			expect(await roles.update('ghost', { label: 'X' })).toBeNull();
			await expect(roles.update('reader', { label: 'Hacked' })).rejects.toBeInstanceOf(
				BuiltInRoleError
			);
			await cleanup?.();
		});

		it('deletes a role only when nobody holds it, in the world or inside a tenant', async () => {
			const { roles, users, tenants, cleanup } = await build();
			await roles.create({ key: 'editor', label: 'Editor', permissions: [] });
			await expect(roles.remove('boss')).rejects.toBeInstanceOf(BuiltInRoleError);
			expect(await roles.remove('ghost')).toBe(false);

			const ana = await users.create({
				email: 'ana@example.com',
				firstName: 'Ana',
				passwordHash: 'x',
				roles: ['editor']
			});
			await expect(roles.remove('editor')).rejects.toMatchObject({
				name: 'RoleInUseError',
				key: 'editor',
				holders: 1
			});
			await users.update(ana.id, { roles: [] });

			const acme = await tenants.createTenant({ slug: 'acme', name: 'Acme' });
			await tenants.setMembership({ tenantId: acme.id, userId: ana.id, roles: ['editor'] });
			await expect(roles.remove('editor')).rejects.toBeInstanceOf(RoleInUseError);
			await tenants.removeMembership(acme.id, ana.id);

			expect(await roles.remove('editor')).toBe(true);
			expect(await roles.get('editor')).toBeNull();
			await cleanup?.();
		});

		it('adds up what roles grant: built-in and custom, `*` included, unknown keys nothing', async () => {
			const { roles, cleanup } = await build();
			await roles.create({ key: 'editor', label: 'Editor', permissions: ['posts.write'] });
			expect((await roles.permissionsOf(['reader', 'editor'])).sort()).toEqual([
				'posts.read',
				'posts.write'
			]);
			expect(await roles.permissionsOf(['boss'])).toEqual(['*']);
			expect(await roles.permissionsOf(['ghost'])).toEqual([]);
			expect(await roles.permissionsOf([])).toEqual([]);
			await cleanup?.();
		});

		it('keeps custom roles as data: another instance over the same database sees them', async () => {
			const { collections, users, tenants, roles, cleanup } = await build();
			await roles.create({ key: 'editor', label: 'Editor', permissions: ['posts.read'] });
			const again = new RoleSystemImplementation(collections, {
				builtIn: BUILT_IN,
				knownPermissions: () => KNOWN,
				users,
				tenants
			});
			expect((await again.list()).map((r) => r.key)).toEqual(['boss', 'reader', 'editor']);
			await cleanup?.();
		});
	});
}

describe('the authorizer', () => {
	it('answers for every plugin that asks "may this person do this?", from the roles, the superuser flag and the account state', async () => {
		const chakana = createChakana({
			secret: 's',
			roles: { reader: { label: 'Reader', permissions: ['posts.read'] } }
		});
		const pacha = createPacha({
			plugins: [chakana],
			collections: memoryCollections(),
			permissions: [
				{ key: 'posts.read', label: 'Read' },
				{ key: 'posts.write', label: 'Write' }
			]
		});
		const can = (user: { id?: string; email: string }, permission: string) =>
			pacha.system(AuthorizerSystem).can(user, permission);
		const reader = await chakana.accounts.createUser({
			email: 'r@example.com',
			firstName: 'R',
			passwordHash: 'x',
			roles: ['reader']
		});
		const root = await chakana.accounts.createUser({
			email: 'root@example.com',
			firstName: 'Root',
			passwordHash: 'x',
			isSuperuser: true
		});
		const off = await chakana.accounts.createUser({
			email: 'off@example.com',
			firstName: 'Off',
			passwordHash: 'x',
			roles: ['reader'],
			isActive: false
		});

		expect(await can(reader, 'posts.read')).toBe(true);
		expect(await can(reader, 'posts.write')).toBe(false);
		expect(await can(root, 'posts.write')).toBe(true);
		expect(await can(off, 'posts.read')).toBe(false);
		expect(await can({ email: 'nobody@example.com' }, 'posts.read')).toBe(false);
		// from a session user too: only an id and an email
		expect(await can({ id: reader.id, email: reader.email }, 'posts.read')).toBe(true);
	});
});

describe('roles in chakana', () => {
	const PERMISSIONS = [
		{ key: 'posts.read', label: 'Read posts' },
		{ key: 'posts.write', label: 'Write posts' }
	];
	const host = (
		config: Record<string, unknown> = {},
		plugins: ReturnType<typeof definePlugin>[] = []
	) => {
		const chakana = createChakana({ secret: 's', ...config });
		const pacha = createPacha({
			plugins: [chakana, ...plugins],
			collections: memoryCollections(),
			permissions: PERMISSIONS
		});
		return { chakana, pacha };
	};

	it('refuses to start when a built-in role grants a permission nobody declared, naming the closest one', () => {
		expect(() => host({ roles: { editor: { label: 'E', permissions: ['posts.writ'] } } })).toThrow(
			/Role "editor" of createChakana\(\{ roles \}\) grants "posts.writ", which no plugin declares\. Did you mean "posts.write"\?/
		);
		expect(() => host({ roles: { admin: { label: 'A', permissions: ['*'] } } })).not.toThrow();
	});

	it('takes the roles plugins ship as built-in roles, next to the ones in the config', async () => {
		const shipping = definePlugin({
			name: 'blog',
			roles: [{ key: 'author', label: 'Author', permissions: ['posts.read', 'posts.write'] }]
		});
		const { chakana } = host(
			{ roles: { reader: { label: 'Reader', permissions: ['posts.read'] } } },
			[shipping]
		);
		expect((await chakana.roles.list()).map((r) => [r.key, r.builtIn])).toEqual([
			['reader', true],
			['author', true]
		]);
		expect(() =>
			host({ roles: { author: { label: 'Dup', permissions: [] } } }, [shipping])
		).toThrow(
			/Role "author" is defined in createChakana\(\{ roles \}\) and also shipped by a plugin/
		);
	});

	it('gives a person what a custom role grants, and takes it away the moment the role changes', async () => {
		const { chakana } = host();
		await chakana.roles.create({ key: 'editor', label: 'Editor', permissions: ['posts.read'] });
		const ana = await chakana.accounts.createUser({
			email: 'ana@example.com',
			firstName: 'Ana',
			passwordHash: 'x',
			roles: ['editor']
		});
		expect((await chakana.access.of(ana)).can('posts.read')).toBe(true);
		expect((await chakana.access.of(ana)).can('posts.write')).toBe(false);
		await chakana.roles.update('editor', { permissions: ['posts.write'] });
		const after = await chakana.access.of(ana);
		expect([after.can('posts.read'), after.can('posts.write')]).toEqual([false, true]);
		await expect(chakana.roles.remove('editor')).rejects.toBeInstanceOf(RoleInUseError);
	});
});
