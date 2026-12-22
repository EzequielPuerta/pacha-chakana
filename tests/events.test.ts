import type { Cookies } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { createPacha } from '@pacha-cms/core';
import type { CollectionEvent, DomainEvent } from '@pacha-cms/core';
import { redactEntity, REDACTED } from '@pacha-cms/core/collections';
import { memoryCollections } from '@pacha-cms/core/collections/memory';
import { createChakana } from '../src/lib/server/index.js';
import { userSchema } from '../src/lib/server/systems/index.js';

const form = (fields: Record<string, string>) => {
	const data = new FormData();
	for (const [k, v] of Object.entries(fields)) data.append(k, v);
	return new Request('http://localhost/x', { method: 'POST', body: data });
};
const cookies = () => {
	const jar = new Map<string, string>();
	return {
		get: (n: string) => jar.get(n),
		set: (n: string, v: string) => void jar.set(n, v),
		delete: (n: string) => void jar.delete(n)
	} as unknown as Cookies;
};
const redirectOf = async (run: () => unknown) => {
	try {
		await run();
	} catch (e) {
		return (e as { location?: string }).location;
	}
};

function setup() {
	const events: DomainEvent[] = [];
	const writes: CollectionEvent[] = [];
	const chakana = createChakana({
		secret: 's',
		hasher: { algorithm: 'scrypt', ln: 10 },
		registration: { enabled: true },
		paths: { login: '/login', home: '/home' }
	});
	createPacha({
		plugins: [chakana],
		collections: memoryCollections(),
		hooks: [
			{ onEvent: (e) => void events.push(e) },
			{ needsPrevious: true, before: (e) => void writes.push(e) }
		]
	});
	return { chakana, events, writes };
}

describe('what chakana tells the hooks', () => {
	it('says who logged in, who failed (by email only, never the password), who logged out and who changed a password', async () => {
		const { chakana, events } = setup();
		const user = await chakana.accounts.createUser({
			email: 'Ana@Example.com',
			firstName: 'Ana',
			lastName: 'P',
			passwordHash: await chakana.accounts.hashPassword('secret123')
		});
		const jar = cookies();
		const login = (email: string, password: string) =>
			chakana.routes.login.actions.login({
				request: form({ email, password }),
				cookies: jar,
				url: new URL('http://x/login')
			} as never);

		expect(await login('ana@example.com', 'wrong')).toMatchObject({ status: 401 });
		expect(await redirectOf(() => login('ANA@example.com', 'secret123'))).toBe('/home');
		expect(
			await redirectOf(() =>
				chakana.routes.logout.actions.default({
					cookies: jar,
					locals: { user: { id: user.id, email: user.email } }
				} as never)
			)
		).toBe('/login');
		await chakana.routes.users.actions
			.changePassword({
				request: form({
					currentPassword: 'secret123',
					newPassword: 'another456',
					repeatPassword: 'another456'
				}),
				locals: { user: { id: user.id, email: user.email, firstName: 'Ana', lastName: 'P' } },
				cookies: jar
			} as never)
			.catch(() => undefined);

		expect(events.map((e) => [e.type, e.system])).toEqual([
			['chakana.login-failed', 'chakana.routes'],
			['chakana.login', 'chakana.routes'],
			['chakana.logout', 'chakana.routes'],
			['chakana.password-changed', 'chakana.routes']
		]);
		expect(events[0].data).toEqual({ email: 'ana@example.com' });
		expect(events[1].data).toEqual({ userId: user.id, email: 'ana@example.com' });
		expect(JSON.stringify(events)).not.toContain('secret123');
		expect(JSON.stringify(events)).not.toContain('wrong');
	});

	it('says who registered', async () => {
		const { chakana, events } = setup();
		await redirectOf(() =>
			chakana.routes.register.actions.default({
				request: form({
					email: 'new@example.com',
					password: 'pw123456',
					firstName: 'N',
					lastName: 'U'
				}),
				cookies: cookies()
			} as never)
		);
		expect(events.map((e) => e.type)).toEqual(['chakana.registered']);
	});
});

describe('the password hash', () => {
	it('is a sensitive field: stored as it is, but hidden from whoever records or shows an entity', async () => {
		const { chakana, writes } = setup();
		await chakana.accounts.createUser({
			email: 'a@example.com',
			firstName: 'A',
			lastName: 'B',
			passwordHash: 'salt:hash'
		});
		const inserted = writes.find(
			(w) => w.collection === 'chakana_users' && w.operation === 'insert'
		)!;
		expect(inserted.system).toBe('chakana.users');
		expect(redactEntity(inserted.schema, inserted.entity!)).toMatchObject({
			email: 'a@example.com',
			passwordHash: REDACTED
		});
		expect(inserted.entity).toMatchObject({ passwordHash: 'salt:hash' });
		expect((userSchema.passwordHash as unknown as { isSensitive: boolean }).isSensitive).toBe(true);
	});
});
