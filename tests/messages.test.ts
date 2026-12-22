import { describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
import { createPacha } from '@pacha-cms/core';
import { memoryCollections } from '@pacha-cms/core/collections/memory';
import { chakanaMessages, createChakana } from '../src/lib/server/index.js';

// viracocha's root needs SvelteKit's runtime, which a unit test does not have: only the labels are under test.
vi.mock('viracocha', () => ({
	AttributeType: new Proxy({}, { get: (_, key) => String(key) }),
	AvatarCell: {},
	formatDatetime: () => () => '',
	formatBoolean:
		(yes = 'Yes', no = 'No') =>
		() =>
		(value: unknown) =>
			value ? yes : no
}));

function event(accept?: string) {
	const jar = new Map<string, string>();
	return {
		url: new URL('http://localhost/login'),
		request: new Request('http://localhost/login', {
			method: 'POST',
			headers: accept ? { 'accept-language': accept } : {},
			body: new URLSearchParams({ email: 'ana@example.com', password: 'nope' })
		}),
		cookies: {
			get: (n: string) => jar.get(n),
			set: (n: string, v: string) => void jar.set(n, v),
			delete: (n: string) => void jar.delete(n)
		},
		locals: {} as Record<string, unknown>
	} as unknown as RequestEvent;
}

/** Fails a login through `pacha.handle`, the way a request would, and returns what the form shows. */
async function loginError(
	pacha: ReturnType<typeof createPacha>,
	chakana: ReturnType<typeof createChakana>,
	accept?: string
) {
	const ev = event(accept);
	let error: unknown;
	await pacha.handle({
		event: ev,
		resolve: async () => {
			const result = (await chakana.routes.login.actions.login(ev as never)) as {
				data: { error: string };
			};
			error = result.data.error;
			return new Response('ok');
		}
	});
	return error;
}

describe('what chakana says', () => {
	const make = (messages?: Record<string, Record<string, string>>) => {
		const chakana = createChakana({ secret: 'x'.repeat(32) });
		// Without chakana's own `handle` (it only reads the session): SvelteKit's `sequence` needs a live server, and what is tested here is the language.
		return {
			chakana,
			pacha: createPacha({
				plugins: [{ ...chakana.plugin, handle: undefined }],
				collections: memoryCollections(),
				messages
			})
		};
	};

	it('speaks the language of the request, Spanish by default', async () => {
		const { chakana, pacha } = make();
		expect(await loginError(pacha, chakana)).toBe('Credenciales inválidas');
		expect(await loginError(pacha, chakana, 'en-US,en;q=0.9')).toBe('Invalid credentials');
	});

	it('is overridden by the app, by its full key, in one language only', async () => {
		const { chakana, pacha } = make({
			en: { 'chakana.errors.invalidCredentials': 'Wrong email or password' }
		});
		expect(await loginError(pacha, chakana, 'en')).toBe('Wrong email or password');
		expect(await loginError(pacha, chakana, 'es')).toBe('Credenciales inválidas');
	});

	it('is translated into a language the app adds, falling back to Spanish for the rest', async () => {
		const { chakana, pacha } = make({
			pt: { 'chakana.errors.invalidCredentials': 'Credenciais inválidas' }
		});
		expect(await loginError(pacha, chakana, 'pt-BR')).toBe('Credenciais inválidas');
		expect(pacha.missingMessages('pt')).toContain('chakana.errors.forbidden');
	});

	it('ships the same keys in Spanish and English, which the type already enforces', () => {
		expect(Object.keys(chakanaMessages.catalogs.es!).sort()).toEqual(
			Object.keys(chakanaMessages.catalogs.en!).sort()
		);
	});

	it('translates its menu and permission labels for whoever reads them', async () => {
		const { pacha } = make();
		let labels: string[] = [];
		const ev = event('en');
		await pacha.handle({
			event: ev,
			resolve: async () => (
				(labels = [
					...pacha.adminNav().map((n) => n.label),
					...pacha.permissions().map((p) => p.label)
				]),
				new Response('ok')
			)
		});
		expect(labels).toEqual(['Users', 'Roles', 'Manage users', 'Manage roles']);
	});
});

describe('the screens of chakana', () => {
	it('label their columns in the language they are given', async () => {
		const { userMetadata, roleMetadata } = await import('../src/lib/client/meta.js');
		const { scopedTranslator } = await import('@pacha-cms/core/i18n');
		const en = scopedTranslator(chakanaMessages, 'en');
		expect(userMetadata([], en).firstName.label).toBe('First name');
		expect(roleMetadata([], en).builtIn.formatter()(true)).toBe('Built-in');
		expect(userMetadata().firstName.label).toBe('Nombre');
	});
});
