import { describe, expect, it } from 'vitest';
import { DuplicateSlugError } from '../errors.js';
import type { TenantSystem } from '../server/systems/tenants.js';
import { withFixture } from './shared/fixtures.js';
import type { SystemFactory } from './shared/fixtures.js';

export function tenantSystemConformance(label: string, factory: SystemFactory<TenantSystem>): void {
	describe(`TenantSystem conformance: ${label}`, () => {
		// People are identified by UUIDs, as chakana's own users are.
		const [U1, U2] = [
			'0a0a0a0a-0000-4000-8000-000000000001',
			'0a0a0a0a-0000-4000-8000-000000000002'
		];
		const open = withFixture(factory);

		it('creates and finds tenants by id and slug', async () => {
			const system = await open();
			const tenant = await system.createTenant({ slug: 'acme', name: 'Acme' });
			expect(tenant).toMatchObject({ slug: 'acme', name: 'Acme' });
			expect(tenant.createdAt).toBeInstanceOf(Date);
			expect((await system.findTenantById(tenant.id))?.slug).toBe('acme');
			expect((await system.findTenantBySlug('acme'))?.id).toBe(tenant.id);
			expect(await system.findTenantBySlug('nope')).toBeNull();
			expect(await system.findTenantById('nope')).toBeNull();
		});

		it('rejects a duplicate slug', async () => {
			const system = await open();
			await system.createTenant({ slug: 'acme', name: 'Acme' });
			await expect(system.createTenant({ slug: 'acme', name: 'Again' })).rejects.toBeInstanceOf(
				DuplicateSlugError
			);
		});

		it('lists tenants ordered by name', async () => {
			const system = await open();
			await system.createTenant({ slug: 'b', name: 'Beta' });
			await system.createTenant({ slug: 'a', name: 'Alfa' });
			expect((await system.listTenants()).map((t) => t.name)).toEqual(['Alfa', 'Beta']);
		});

		it('sets, replaces and removes memberships', async () => {
			const system = await open();
			const t = await system.createTenant({ slug: 'acme', name: 'Acme' });
			await system.setMembership({ tenantId: t.id, userId: U1, roles: ['editor'] });
			await system.setMembership({ tenantId: t.id, userId: U2, roles: [] });
			expect(await system.membershipsOfUser(U1)).toEqual([
				{ tenantId: t.id, userId: U1, roles: ['editor'] }
			]);

			await system.setMembership({ tenantId: t.id, userId: U1, roles: ['admin', 'editor'] });
			const members = await system.membersOfTenant(t.id);
			expect(members).toHaveLength(2);
			expect(members.find((m) => m.userId === U1)?.roles).toEqual(['admin', 'editor']);

			await system.removeMembership(t.id, U1);
			expect(await system.membershipsOfUser(U1)).toEqual([]);
			expect(await system.membersOfTenant(t.id)).toHaveLength(1);
		});

		it('keeps memberships of different tenants apart', async () => {
			const system = await open();
			const a = await system.createTenant({ slug: 'a', name: 'A' });
			const b = await system.createTenant({ slug: 'b', name: 'B' });
			await system.setMembership({ tenantId: a.id, userId: U1, roles: ['x'] });
			await system.setMembership({ tenantId: b.id, userId: U1, roles: ['y'] });
			const mine = await system.membershipsOfUser(U1);
			expect(mine.map((m) => m.roles[0]).sort()).toEqual(['x', 'y']);
			expect(await system.membersOfTenant(a.id)).toHaveLength(1);
		});
	});
}
