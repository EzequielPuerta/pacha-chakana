import { describe, expect, it } from 'vitest';
import type { CollectionFactory } from '@pacha-cms/core/collections';
import { memoryCollections } from '@pacha-cms/core/collections/memory';
import { DuplicateEmailError, DuplicateSlugError } from '../src/lib/errors.js';
import {
	SessionRecords,
	TenantSystemImplementation,
	UserSystemImplementation
} from '../src/lib/server/systems/index.js';
import { tenantSystemConformance, userSystemConformance } from '../src/lib/testing/index.js';
import { engines } from './engines.js';

// The systems are written once; what changes is the CollectionFactory underneath. Same suites, every engine.

for (const [engine, open] of Object.entries(engines)) {
	const label = `collections over ${engine}`;
	userSystemConformance(label, async () => {
		const { collections, cleanup } = await open();
		return { system: new UserSystemImplementation(collections), cleanup };
	});
	tenantSystemConformance(label, async () => {
		const { collections, cleanup } = await open();
		return { system: new TenantSystemImplementation(collections), cleanup };
	});

	const [U1, U2] = ['0a0a0a0a-0000-4000-8000-000000000001', '0a0a0a0a-0000-4000-8000-000000000002'];
	describe(`session records (${engine})`, () => {
		const future = () => new Date(Date.now() + 60_000);
		const records = async () => {
			const { collections, cleanup } = await open();
			return { records: new SessionRecords(collections), cleanup };
		};

		it('stores and finds a session', async () => {
			const { records: store, cleanup } = await records();
			const expiresAt = future();
			await store.create({ id: 's1', userId: U1, expiresAt });
			const found = await store.find('s1');
			expect(found).toMatchObject({ id: 's1', userId: U1 });
			expect(found!.expiresAt.getTime()).toBe(expiresAt.getTime());
			expect(await store.find('missing')).toBeNull();
			await cleanup?.();
		});

		it('deletes one session, or every session of a user and only theirs', async () => {
			const { records: store, cleanup } = await records();
			await store.create({ id: 's1', userId: U1, expiresAt: future() });
			await store.create({ id: 's2', userId: U1, expiresAt: future() });
			await store.create({ id: 's3', userId: U2, expiresAt: future() });
			await store.delete('s3');
			expect(await store.find('s3')).toBeNull();
			await store.create({ id: 's3', userId: U2, expiresAt: future() });
			await store.deleteByUser(U1);
			expect(await store.find('s1')).toBeNull();
			expect(await store.find('s2')).toBeNull();
			expect(await store.find('s3')).not.toBeNull();
			await cleanup?.();
		});

		it('purges only the expired ones, using a range query instead of reading everything', async () => {
			const { records: store, cleanup } = await records();
			const now = new Date('2026-12-10T12:00:00.000Z');
			await store.create({
				id: 'old',
				userId: U1,
				expiresAt: new Date('2026-12-10T11:59:59.000Z')
			});
			await store.create({ id: 'edge', userId: U1, expiresAt: now });
			await store.create({
				id: 'new',
				userId: U1,
				expiresAt: new Date('2026-12-10T12:00:01.000Z')
			});
			await store.purgeExpired(now);
			expect(await store.find('old')).toBeNull();
			expect(await store.find('edge')).toBeNull();
			expect(await store.find('new')).not.toBeNull();
			await cleanup?.();
		});
	});

	describe(`systems specifics (${engine})`, () => {
		it('only one of many simultaneous sign-ups with the same email wins', async () => {
			const { collections, cleanup } = await open();
			const users = new UserSystemImplementation(collections);
			const attempts = await Promise.allSettled(
				Array.from({ length: 8 }, () =>
					users.create({ email: 'race@example.com', firstName: 'R', passwordHash: 'x' })
				)
			);
			expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1);
			for (const a of attempts)
				if (a.status === 'rejected') expect(a.reason).toBeInstanceOf(DuplicateEmailError);
			expect(await users.list()).toHaveLength(1);
			await cleanup?.();
		});

		it('only one of many simultaneous tenants with the same slug wins', async () => {
			const { collections, cleanup } = await open();
			const tenants = new TenantSystemImplementation(collections);
			const attempts = await Promise.allSettled(
				Array.from({ length: 8 }, () => tenants.createTenant({ slug: 'acme', name: 'Acme' }))
			);
			expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1);
			for (const a of attempts)
				if (a.status === 'rejected') expect(a.reason).toBeInstanceOf(DuplicateSlugError);
			await cleanup?.();
		});
	});
}

describe('collection names', () => {
	it('are chakana_*, so chakana never collides with the host app', () => {
		const names: string[] = [];
		const spy: CollectionFactory = (name, options) => {
			names.push(name);
			return memoryCollections()(name, options);
		};
		new UserSystemImplementation(spy);
		new SessionRecords(spy);
		new TenantSystemImplementation(spy);
		expect(names.sort()).toEqual([
			'chakana_memberships',
			'chakana_sessions',
			'chakana_tenants',
			'chakana_users'
		]);
	});
});
