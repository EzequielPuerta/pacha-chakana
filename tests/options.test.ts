import { createPacha } from '@pacha-cms/core';
import { memoryCollections } from '@pacha-cms/core/collections/memory';
import { describe, expect, it } from 'vitest';
import {
	AccessSystem,
	AccountSystem,
	createChakana,
	SessionSystem,
	TenantSystem,
	UserSystem
} from '../src/lib/server/index.js';

// A mistake in plain JavaScript (or behind `as any`) gets a message that says how to fix it, not a crash at the first login.
const create = (options: unknown) => createChakana(options as never);

describe('createChakana options', () => {
	it('says what is missing and what to pass', () => {
		expect(() => create({})).toThrow(
			/createChakana: missing required option "secret" \(signs sessions and reset links/
		);
	});

	it('needs no storage itself: createPacha says where to pass it', () => {
		expect(() => createPacha({ plugins: [createChakana({ secret: 's' }).plugin] })).toThrow(
			/System "chakana.users" needs collections and none were given.*"chakana"/
		);
	});

	it('takes storage from createPacha, from the plugin, or per system', () => {
		const spy = () => {
			const names: string[] = [];
			const inner = memoryCollections();
			return {
				names,
				factory: ((name: string, options: never) => (
					names.push(name),
					inner(name, options)
				)) as typeof inner
			};
		};
		const options = { secret: 's', sessions: { revocable: true }, tenants: { enabled: true } };
		const a = spy();
		createPacha({ plugins: [createChakana(options).plugin], collections: a.factory });
		expect(a.names.sort()).toEqual([
			'chakana_memberships',
			'chakana_roles',
			'chakana_sessions',
			'chakana_tenants',
			'chakana_users'
		]);

		const own = spy();
		const rest = spy();
		createPacha({
			plugins: [
				createChakana({
					...options,
					collections: rest.factory,
					storage: { users: { collections: own.factory } }
				}).plugin
			],
			collections: memoryCollections()
		});
		expect(own.names).toEqual(['chakana_users']);
		expect(rest.names.sort()).toEqual([
			'chakana_memberships',
			'chakana_roles',
			'chakana_sessions',
			'chakana_tenants'
		]);
	});

	it('lets the host choose the real collection names: an exact map, a function, or one for a single system', () => {
		const asked = (use: (factory: ReturnType<typeof memoryCollections>) => void) => {
			const names: string[] = [];
			const inner = memoryCollections();
			use(
				((name: string, options: never) => (names.push(name), inner(name, options))) as typeof inner
			);
			return names.sort();
		};
		const options = { secret: 's', sessions: { revocable: true }, tenants: { enabled: true } };
		expect(
			asked((c) =>
				createPacha({
					plugins: [createChakana({ ...options, names: { chakana_users: 'users' } })],
					collections: c
				})
			)
		).toEqual([
			'chakana_memberships',
			'chakana_roles',
			'chakana_sessions',
			'chakana_tenants',
			'users'
		]);
		expect(
			asked((c) =>
				createPacha({
					plugins: [createChakana({ ...options, names: (name) => name.replace(/^chakana_/, '') })],
					collections: c
				})
			)
		).toEqual(['memberships', 'roles', 'sessions', 'tenants', 'users']);
		expect(
			asked((c) =>
				createPacha({
					plugins: [
						createChakana({
							...options,
							storage: { users: { names: { chakana_users: 'accounts' } } }
						})
					],
					collections: c
				})
			)
		).toEqual([
			'accounts',
			'chakana_memberships',
			'chakana_roles',
			'chakana_sessions',
			'chakana_tenants'
		]);
	});

	it('provides only the systems that are turned on, under typed names', () => {
		const plain = createPacha({
			plugins: [createChakana({ secret: 's' }).plugin],
			collections: memoryCollections()
		});
		expect(plain.systems().map((s) => s.name)).toEqual([
			'chakana.users',
			'chakana.sessions',
			'chakana.accounts',
			'chakana.roles',
			'chakana.access',
			'pacha.authorizer',
			'pacha.assets'
		]);
		const chakana = createChakana({ secret: 's', tenants: { enabled: true } });
		const full = createPacha({ plugins: [chakana.plugin], collections: memoryCollections() });
		expect(full.systems().map((s) => s.name)).toContain('chakana.tenants');
		expect(chakana.users).toBe(full.system(UserSystem));
		expect(chakana.sessions).toBe(full.system(SessionSystem));
		expect(chakana.accounts).toBe(full.system(AccountSystem));
		expect(chakana.access).toBe(full.system(AccessSystem));
		expect(chakana.routes).toBe(chakana.routes); // built once, not a system
		expect(chakana.tenants).toBe(full.system(TenantSystem));
		expect(createChakana({ secret: 's' }).tenants).toBeUndefined();
	});

	it('explains itself when its systems are used before createPacha composed it', () => {
		expect(() => createChakana({ secret: 's' }).users).toThrow(
			/chakana: it has not been composed yet/
		);
	});

	it("lets the host replace the users with its own system, which is the host's responsibility", async () => {
		const mine = {
			findById: async () => null,
			findByEmail: async () => null,
			list: async () => [],
			create: async () => {
				throw new Error('closed');
			},
			update: async () => null
		};
		const chakana = createChakana({ secret: 's' });
		const pacha = createPacha({
			plugins: [chakana.plugin],
			collections: memoryCollections(),
			systems: [(await import('@pacha-cms/core')).provide(UserSystem, () => mine)]
		});
		expect(chakana.users).toBe(mine);
		expect(pacha.systems().find((s) => s.name === 'chakana.users')?.replaced).toBe(true);
	});

	it('suggests the right name for a typo', () => {
		expect(() => create({ secret: 's', role: {} })).toThrow(
			/unknown option "role"\. Did you mean "roles"\?/
		);
		expect(() => create({ secret: 's', session: {} })).toThrow(
			/unknown option "session"\. Did you mean "sessions"\?/
		);
	});

	it('explains what it expected when called without options', () => {
		expect(() => create(undefined)).toThrow(
			/createChakana: expected an options object like \{ secret, … \}, got undefined/
		);
	});

	it('accepts the minimal valid config', () => {
		expect(() => createChakana({ secret: 's' })).not.toThrow();
	});
});

describe('createChakana nested options', () => {
	const base = () => ({ secret: 's' });

	it('catches a typo inside cookie, paths, registration and passwordReset, with the full path', () => {
		expect(() => create({ ...base(), cookie: { sameSte: 'lax' } })).toThrow(
			/unknown option "cookie\.sameSte"\. Did you mean "cookie\.sameSite"\?/
		);
		expect(() => create({ ...base(), paths: { logn: '/in' } })).toThrow(
			/unknown option "paths\.logn"\. Did you mean "paths\.login"\?/
		);
		expect(() => create({ ...base(), passwordReset: { ttl: 5 } })).toThrow(
			/unknown option "passwordReset\.ttl"\. Did you mean "passwordReset\.ttlSeconds"\?/
		);
		expect(() => create({ ...base(), usersAdmin: { openToAuthenticate: true } })).toThrow(
			/Did you mean "usersAdmin\.openToAuthenticated"\?/
		);
	});

	it('checks sessions, tenants and storage', () => {
		expect(() => create({ ...base(), sessions: { revocabel: true } })).toThrow(
			/unknown option "sessions\.revocabel"\. Did you mean "sessions\.revocable"\?/
		);
		expect(() => create({ ...base(), tenants: {} })).toThrow(
			/missing required option "tenants\.enabled"/
		);
		expect(() => create({ ...base(), storage: { user: {} } })).toThrow(
			/unknown option "storage\.user"\. Did you mean "storage\.users"\?/
		);
		expect(() => create({ ...base(), storage: { users: { name: {} } } })).toThrow(
			/unknown option "storage\.users\.name"\. Did you mean "storage\.users\.names"\?/
		);
	});

	it('requires registration.enabled when registration is given', () => {
		expect(() => create({ ...base(), registration: { defaultRoles: [] } })).toThrow(
			/missing required option "registration\.enabled"/
		);
	});

	it('checks each role has a label and permissions', () => {
		expect(() => create({ ...base(), roles: { editor: { label: 'E' } } })).toThrow(
			/missing required option "roles\.editor\.permissions" \(a list of permission keys/
		);
		expect(() => create({ ...base(), roles: { editor: { label: 'E', permisions: [] } } })).toThrow(
			/Did you mean "roles\.editor\.permissions"\?/
		);
	});

	it('has no `messages` of its own: what it says is overridden in createPacha({ messages }), by its full key', () => {
		expect(() => create({ ...base(), messages: { forbidden: 'No' } })).toThrow(
			/unknown option "messages"/
		);
	});

	it('accepts a full valid config', () => {
		expect(() =>
			create({
				...base(),
				roles: { editor: { label: 'Editor', permissions: ['harawi.documents.write'] } },
				cookie: {
					name: 'c',
					maxAge: 60,
					domain: '.example.com',
					secure: false,
					sameSite: 'strict'
				},
				paths: { login: '/in', home: '/home', adminUsers: '/a/u', allowedRedirectPrefixes: ['/a'] },
				registration: { enabled: true, defaultRoles: ['editor'] },
				passwordReset: { ttlSeconds: 60, send: () => {} },
				usersAdmin: { openToAuthenticated: false }
			})
		).not.toThrow();
	});
});
