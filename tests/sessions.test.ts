import type { Cookies } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { memoryCollections } from '@pacha-cms/core/collections/memory';
import { createPacha } from '@pacha-cms/core';
import { createChakana } from '../src/lib/server/index.js';
import { JwtCodec } from '../src/lib/server/security/jwt.js';
import { nowSeconds } from '../src/lib/server/security/primitives.js';

const SECRET = 'unit-secret';

function make(over: Record<string, unknown> = {}) {
	const chakana = createChakana({
		secret: SECRET,
		hasher: { algorithm: 'scrypt', ln: 10 },
		superAdmin: () => ({ email: 'Root@Example.com', password: 'rootpass' }),
		...over
	});
	createPacha({ plugins: [chakana.plugin], collections: memoryCollections() });
	return { users: chakana.users, chakana };
}

const user = { id: 'u1', email: 'a@x.com', firstName: 'Ada', lastName: 'Lovelace' } as never;

describe('signed session cookie', () => {
	it('is written with hardened options and the configured lifetime', async () => {
		const { chakana } = make({
			cookie: { name: 'admin_session', maxAge: 600, secure: () => true, domain: '.example.com' }
		});
		const set = vi.fn();
		await chakana.sessions.start({ set } as unknown as Cookies, user);
		expect(set).toHaveBeenCalledWith(
			'admin_session',
			expect.any(String),
			expect.objectContaining({
				path: '/',
				httpOnly: true,
				sameSite: 'lax',
				secure: true,
				maxAge: 600,
				domain: '.example.com'
			})
		);
	});

	it('is deleted with the same path and domain it was set with', async () => {
		const { chakana } = make({ cookie: { name: 'admin_session', domain: '.example.com' } });
		const del = vi.fn();
		await chakana.sessions.end({ get: () => undefined, delete: del } as unknown as Cookies);
		expect(del).toHaveBeenCalledWith(
			'admin_session',
			expect.objectContaining({ path: '/', domain: '.example.com' })
		);
	});

	it('round-trips the person it was issued for', async () => {
		const { chakana } = make();
		const set = vi.fn();
		await chakana.sessions.start({ set } as unknown as Cookies, user);
		expect(chakana.sessions.parse(set.mock.calls[0][1])).toEqual({
			id: 'u1',
			email: 'a@x.com',
			firstName: 'Ada',
			lastName: 'Lovelace'
		});
	});

	it('rejects expired tokens, tokens without an email, and other secrets', () => {
		const { chakana } = make();
		const mine = new JwtCodec(SECRET);
		expect(
			chakana.sessions.parse(mine.encode({ email: 'a@x.com', exp: nowSeconds() - 1 }))
		).toBeNull();
		expect(
			chakana.sessions.parse(mine.encode({ firstName: 'x', exp: nowSeconds() + 60 }))
		).toBeNull();
		expect(
			chakana.sessions.parse(
				new JwtCodec('other').encode({ email: 'a@x.com', exp: nowSeconds() + 60 })
			)
		).toBeNull();
		expect(chakana.sessions.parse('garbage')).toBeNull();
	});

	it('still accepts older cookies that carry no id, defaulting missing names to empty strings', () => {
		const { chakana } = make();
		const old = new JwtCodec(SECRET).encode({ email: 'a@x.com', exp: nowSeconds() + 60 });
		expect(chakana.sessions.parse(old)).toEqual({
			id: undefined,
			email: 'a@x.com',
			firstName: '',
			lastName: ''
		});
	});

	it('reads the secret lazily, so it may come from runtime env', async () => {
		let secret = 'first';
		const { chakana } = make({ secret: () => secret });
		const set = vi.fn();
		secret = 'late-bound';
		await chakana.sessions.start({ set } as unknown as Cookies, user);
		expect(new JwtCodec('late-bound').decode(set.mock.calls[0][1])).not.toBeNull();
	});
});

describe('seeded superadmin', () => {
	it('is named Super Admin and can log in with the configured password only', async () => {
		const { chakana, users } = make();
		await chakana.accounts.seedSuperAdmin();
		expect(await users.findByEmail('root@example.com')).toMatchObject({
			firstName: 'Super',
			lastName: 'Admin',
			isSuperuser: true
		});
		expect(await chakana.accounts.verifyCredentials('root@example.com', 'rootpass')).not.toBeNull();
		expect(await chakana.accounts.verifyCredentials('root@example.com', 'wrong')).toBeNull();
	});

	it('leaves an existing superuser untouched', async () => {
		const { chakana, users } = make();
		await chakana.accounts.seedSuperAdmin();
		const before = await users.findByEmail('root@example.com');
		await chakana.accounts.seedSuperAdmin();
		expect(await users.findByEmail('root@example.com')).toEqual(before);
	});
});

describe('reset links', () => {
	it('are rejected when the signature or the payload was altered', async () => {
		const sent: string[] = [];
		const { chakana } = make({
			passwordReset: { send: (_e: string, url: string) => void sent.push(url) }
		});
		await chakana.accounts.createUser({
			email: 'a@x.com',
			firstName: 'A',
			lastName: 'B',
			passwordHash: await chakana.accounts.hashPassword('pw')
		});
		await chakana.accounts.requestPasswordReset('a@x.com', 'https://s');
		const token = new URL(sent[0]).searchParams.get('token')!;
		const [payload, signature] = token.split('.');
		const forged = Buffer.from(
			JSON.stringify({ email: 'root@example.com', fp: 'x', exp: Date.now() + 1e6 })
		).toString('base64url');
		expect(await chakana.accounts.verifyResetToken(`${forged}.${signature}`)).toBeNull();
		expect(
			await chakana.accounts.verifyResetToken(`${payload}.${signature.slice(0, -2)}xx`)
		).toBeNull();
		expect(await chakana.accounts.verifyResetToken(token)).toBe('a@x.com');
	});

	it('expire after the configured lifetime', async () => {
		const sent: string[] = [];
		const { chakana } = make({
			passwordReset: { ttlSeconds: 60, send: (_e: string, url: string) => void sent.push(url) }
		});
		await chakana.accounts.createUser({
			email: 'a@x.com',
			firstName: 'A',
			lastName: 'B',
			passwordHash: await chakana.accounts.hashPassword('pw')
		});
		vi.useFakeTimers();
		try {
			await chakana.accounts.requestPasswordReset('a@x.com', 'https://s');
			const token = new URL(sent[0]).searchParams.get('token')!;
			vi.setSystemTime(Date.now() + 61_000);
			expect(await chakana.accounts.verifyResetToken(token)).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('first superuser', () => {
	const request = (chakana: ReturnType<typeof make>['chakana']) =>
		chakana.handle({
			event: { locals: {}, cookies: { get: () => undefined } } as never,
			resolve: async () => new Response('ok')
		});

	it('is created by the first request, once, however many arrive together', async () => {
		const { chakana } = make();
		await Promise.all([request(chakana), request(chakana), request(chakana)]);
		await request(chakana);
		const all = await chakana.users.list();
		expect(all).toHaveLength(1);
		expect(all[0]).toMatchObject({ email: 'root@example.com', isSuperuser: true });
	});

	it('can be given as a plain object, or as a function read later', async () => {
		const { chakana } = make({ superAdmin: { email: 'Plain@Example.com', password: 'pw' } });
		await request(chakana);
		expect((await chakana.users.list()).map((u) => u.email)).toEqual(['plain@example.com']);
	});

	it('is not created when superAdmin is not configured', async () => {
		const { chakana } = make({ superAdmin: undefined });
		await request(chakana);
		expect(await chakana.users.list()).toEqual([]);
	});

	it('fails the request with a clear message when the credentials are incomplete, and tries again on the next one', async () => {
		let credentials: { email?: string; password?: string } = {};
		const { chakana } = make({ superAdmin: () => credentials });
		await expect(request(chakana)).rejects.toThrow(
			/chakana was given `superAdmin`, but it returned no email or no password/
		);
		credentials = { email: 'late@example.com', password: 'pw' };
		await request(chakana);
		expect((await chakana.users.list()).map((u) => u.email)).toEqual(['late@example.com']);
	});
});
