import { describe, expect, it } from 'vitest';
import { DuplicateEmailError } from '../errors.js';
import type { UserSystem } from '../server/systems/users.js';
import { withFixture } from './shared/fixtures.js';
import type { SystemFactory } from './shared/fixtures.js';

const base = {
	email: 'ana@example.com',
	firstName: 'Ana',
	lastName: 'Paz',
	passwordHash: 'salt:hash'
};

/**
 * A factory returns a system that is EMPTY, plus an optional cleanup. Each test gets a fresh one.
 * Run these to check a system of your own, the one you give to `createPacha({ systems })`:
 *
 *   userSystemConformance('mine', async () => ({ system: new MyUserSystem() }));
 */
export function userSystemConformance(label: string, factory: SystemFactory<UserSystem>): void {
	describe(`UserSystem conformance: ${label}`, () => {
		const open = withFixture(factory);

		it('creates a user with sensible defaults', async () => {
			const system = await open();
			const user = await system.create(base);
			expect(user.id).toBeTruthy();
			expect(user).toMatchObject({
				email: 'ana@example.com',
				firstName: 'Ana',
				lastName: 'Paz',
				passwordHash: 'salt:hash',
				isActive: true,
				isSuperuser: false,
				roles: []
			});
			expect(user.createdAt).toBeInstanceOf(Date);
			expect(user.updatedAt).toBeInstanceOf(Date);
		});

		it('accepts a user without a last name', async () => {
			const system = await open();
			const user = await system.create({
				email: 'solo@example.com',
				firstName: 'Solo',
				passwordHash: 'h'
			});
			expect(user.lastName).toBe('');
			expect((await system.findByEmail('solo@example.com'))?.lastName).toBe('');
		});

		it('keeps every field it is given', async () => {
			const system = await open();
			const user = await system.create({
				...base,
				photo: 'data:image/png;base64,AAAA',
				isActive: false,
				isSuperuser: true,
				roles: ['editor', 'operator'],
				extra: { handle: 'ana', nested: { a: [1, 2] } }
			});
			const found = await system.findById(user.id);
			expect(found).toMatchObject({
				photo: 'data:image/png;base64,AAAA',
				isActive: false,
				isSuperuser: true,
				extra: { handle: 'ana', nested: { a: [1, 2] } }
			});
			// Roles are a set: systems need not preserve their order.
			expect([...found!.roles].sort()).toEqual(['editor', 'operator']);
		});

		it('finds by id and by email, and returns null when missing', async () => {
			const system = await open();
			const user = await system.create(base);
			expect((await system.findById(user.id))?.email).toBe('ana@example.com');
			expect((await system.findByEmail('ana@example.com'))?.id).toBe(user.id);
			expect(await system.findById('nope')).toBeNull();
			expect(await system.findByEmail('nobody@example.com')).toBeNull();
		});

		it('rejects a duplicate email on create', async () => {
			const system = await open();
			await system.create(base);
			await expect(system.create({ ...base, firstName: 'Other' })).rejects.toBeInstanceOf(
				DuplicateEmailError
			);
		});

		it('updates only the fields in the patch and bumps updatedAt', async () => {
			const system = await open();
			const user = await system.create({ ...base, roles: ['editor'] });
			await new Promise((r) => setTimeout(r, 5));
			const updated = await system.update(user.id, { firstName: 'Anita', isActive: false });
			expect(updated).toMatchObject({
				firstName: 'Anita',
				lastName: 'Paz',
				isActive: false,
				roles: ['editor'],
				passwordHash: 'salt:hash'
			});
			expect(updated!.updatedAt.getTime()).toBeGreaterThan(user.updatedAt.getTime());
			expect((await system.findById(user.id))?.firstName).toBe('Anita');
		});

		it('can clear roles, the photo and flags through a patch', async () => {
			const system = await open();
			const user = await system.create({
				...base,
				roles: ['editor'],
				photo: 'x',
				isSuperuser: true
			});
			const updated = await system.update(user.id, { roles: [], photo: null, isSuperuser: false });
			expect(updated).toMatchObject({ roles: [], isSuperuser: false });
			expect(updated!.photo ?? null).toBeNull();
		});

		it('returns null when updating a missing user', async () => {
			const system = await open();
			expect(await system.update('nope', { firstName: 'X' })).toBeNull();
		});

		it('rejects an update that takes another account’s email', async () => {
			const system = await open();
			await system.create(base);
			const other = await system.create({ ...base, email: 'bea@example.com' });
			await expect(system.update(other.id, { email: 'ana@example.com' })).rejects.toBeInstanceOf(
				DuplicateEmailError
			);
			expect((await system.findById(other.id))?.email).toBe('bea@example.com');
		});

		it('lists users ordered by first name', async () => {
			const system = await open();
			await system.create({ ...base, email: 'c@x.com', firstName: 'Carla' });
			await system.create({ ...base, email: 'a@x.com', firstName: 'Ana' });
			await system.create({ ...base, email: 'b@x.com', firstName: 'Beto' });
			expect((await system.list()).map((u) => u.firstName)).toEqual(['Ana', 'Beto', 'Carla']);
		});

		it('gives every user a distinct id', async () => {
			const system = await open();
			const a = await system.create(base);
			const b = await system.create({ ...base, email: 'b@x.com' });
			expect(a.id).not.toBe(b.id);
		});
	});
}
