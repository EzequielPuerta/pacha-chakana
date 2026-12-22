import { randomUUID } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { afterEach, describe, expect, it } from 'vitest';
import { createPacha } from '@pacha-cms/core';
import { createChakana } from '../src/lib/server/index.js';
import { SessionRecords } from '../src/lib/server/systems/index.js';
import { engines } from './engines.js';

// The point of this file: the SAME scenarios must pass whatever database sits behind chakana.
const backends = engines;

function fakeCookies(): Cookies & { jar: Map<string, string> } {
	const jar = new Map<string, string>();
	return {
		jar,
		get: (name: string) => jar.get(name),
		set: (name: string, value: string) => void jar.set(name, value),
		delete: (name: string) => void jar.delete(name)
	} as unknown as Cookies & { jar: Map<string, string> };
}

/** Runs something that ends in `redirect()` and returns where it pointed. */
async function redirectOf(run: () => unknown): Promise<string | undefined> {
	try {
		await run();
	} catch (e) {
		return (e as { location?: string }).location;
	}
	return undefined;
}

const form = (fields: Record<string, string | string[]>) => {
	const data = new FormData();
	for (const [k, v] of Object.entries(fields))
		data.append(k, Array.isArray(v) ? JSON.stringify(v) : v);
	return new Request('http://localhost/x', { method: 'POST', body: data });
};

/** The permissions the test roles grant: they have to exist, or the app refuses to start. */
const PERMISSIONS = [
	{ key: 'apikeys.issue', label: 'Issue API keys' },
	{ key: 'posts.write', label: 'Write posts' }
];

const ROLES = {
	operator: { label: 'Acceso a CLI', permissions: ['apikeys.issue'] },
	editor: { label: 'Editor', permissions: ['posts.write'] }
};

for (const [name, open] of Object.entries(backends)) {
	describe(`chakana on ${name}`, () => {
		const cleanups: Array<() => Promise<void>> = [];
		afterEach(async () => {
			while (cleanups.length) await cleanups.pop()!();
		});

		async function setup(
			extra: Partial<Parameters<typeof createChakana>[0]> = {},
			{ stored = false, tenants = false } = {}
		) {
			const backend = await open();
			if (backend.cleanup) cleanups.push(backend.cleanup);
			const sent: Array<{ email: string; url: string }> = [];
			const chakana = createChakana({
				sessions: stored ? { revocable: true } : undefined,
				tenants: tenants ? { enabled: true } : undefined,
				secret: 'test-secret',
				hasher: { algorithm: 'scrypt', ln: 10 },
				roles: ROLES,
				cookie: { name: 'sid', secure: false },
				paths: { login: '/login', home: '/admin', allowedRedirectPrefixes: ['/admin'] },
				superAdmin: () => ({ email: 'Root@Example.com', password: 'rootpass' }),
				passwordReset: { send: (email, url) => void sent.push({ email, url }) },
				...extra
			});
			createPacha({
				plugins: [chakana],
				collections: backend.collections,
				permissions: PERMISSIONS
			});
			return {
				chakana,
				backend: {
					users: chakana.users,
					tenants: chakana.tenants!,
					sessions: new SessionRecords(backend.collections)
				},
				sent
			};
		}

		async function addUser(
			c: Awaited<ReturnType<typeof setup>>,
			over: Record<string, unknown> = {}
		) {
			const email = (over.email as string) ?? `u${randomUUID().slice(0, 6)}@example.com`;
			return c.chakana.accounts.createUser({
				email,
				firstName: 'Una',
				lastName: 'Persona',
				passwordHash: await c.chakana.accounts.hashPassword('secret123'),
				...over
			} as never);
		}

		describe('accounts', () => {
			it('seeds the superadmin once, with a normalised email, and promotes an existing account', async () => {
				const c = await setup();
				await c.chakana.accounts.seedSuperAdmin();
				await c.chakana.accounts.seedSuperAdmin();
				const users = await c.backend.users.list();
				expect(users).toHaveLength(1);
				expect(users[0]).toMatchObject({ email: 'root@example.com', isSuperuser: true });

				const d = await setup({ superAdmin: () => ({ email: 'ana@example.com', password: 'x' }) });
				const ana = await addUser(d, { email: 'ana@example.com' });
				await d.chakana.accounts.seedSuperAdmin();
				expect((await d.backend.users.findById(ana.id))?.isSuperuser).toBe(true);
			});

			it('refuses to seed without credentials', async () => {
				const c = await setup({ superAdmin: () => ({}) });
				await expect(c.chakana.accounts.seedSuperAdmin()).rejects.toThrow(/not set/);
			});

			it('verifies credentials, ignoring email case, and rejects wrong passwords and inactive accounts', async () => {
				const c = await setup();
				await addUser(c, { email: 'ana@example.com' });
				await addUser(c, { email: 'off@example.com', isActive: false });
				expect(
					(await c.chakana.accounts.verifyCredentials(' ANA@example.com ', 'secret123'))?.email
				).toBe('ana@example.com');
				expect(await c.chakana.accounts.verifyCredentials('ana@example.com', 'nope')).toBeNull();
				expect(
					await c.chakana.accounts.verifyCredentials('off@example.com', 'secret123')
				).toBeNull();
				expect(
					await c.chakana.accounts.verifyCredentials('ghost@example.com', 'secret123')
				).toBeNull();
			});

			it('changes a password only with the right current one', async () => {
				const c = await setup();
				const u = await addUser(c, { email: 'ana@example.com' });
				expect(await c.chakana.accounts.changePassword(u.id, 'wrong', 'new-pass')).toBe(
					'wrong-password'
				);
				expect(await c.chakana.accounts.changePassword(u.id, 'secret123', 'new-pass')).toBe('ok');
				expect(
					await c.chakana.accounts.verifyCredentials('ana@example.com', 'new-pass')
				).not.toBeNull();
				expect(
					await c.chakana.accounts.verifyCredentials('ana@example.com', 'secret123')
				).toBeNull();
			});

			it('registers readers only when registration is open, giving them the default roles', async () => {
				const closed = await setup();
				await expect(
					closed.chakana.accounts.register({
						email: 'r@example.com',
						password: 'pw',
						firstName: 'R',
						lastName: 'R'
					})
				).rejects.toThrow(/closed/);

				const open_ = await setup({ registration: { enabled: true, defaultRoles: ['editor'] } });
				const reader = await open_.chakana.accounts.register({
					email: 'R@Example.com',
					password: 'pw',
					firstName: 'R',
					lastName: 'R'
				});
				expect(reader).toMatchObject({
					email: 'r@example.com',
					roles: ['editor'],
					isSuperuser: false
				});
				await expect(
					open_.chakana.accounts.register({
						email: 'r@example.com',
						password: 'pw',
						firstName: 'R',
						lastName: 'R'
					})
				).rejects.toThrow(/already in use/);
			});
		});

		describe('password reset', () => {
			it('emails a single-use link that sets a new password', async () => {
				const c = await setup();
				await addUser(c, { email: 'ana@example.com' });
				expect(
					await c.chakana.accounts.requestPasswordReset('ana@example.com', 'https://site.test')
				).toBe(true);
				const url = new URL(c.sent[0].url);
				expect(url.origin + url.pathname).toBe('https://site.test/reset-password');
				const token = url.searchParams.get('token')!;

				expect(await c.chakana.accounts.verifyResetToken(token)).toBe('ana@example.com');
				expect(await c.chakana.accounts.resetPasswordWithToken(token, 'brand-new')).toBe(true);
				expect(
					await c.chakana.accounts.verifyCredentials('ana@example.com', 'brand-new')
				).not.toBeNull();
				// The link dies with the old password.
				expect(await c.chakana.accounts.resetPasswordWithToken(token, 'again')).toBe(false);
			});

			it('says nothing useful for unknown or inactive accounts and rejects tampered tokens', async () => {
				const c = await setup();
				await addUser(c, { email: 'off@example.com', isActive: false });
				expect(
					await c.chakana.accounts.requestPasswordReset('ghost@example.com', 'https://s')
				).toBe(false);
				expect(await c.chakana.accounts.requestPasswordReset('off@example.com', 'https://s')).toBe(
					false
				);
				expect(c.sent).toHaveLength(0);
				expect(await c.chakana.accounts.verifyResetToken('garbage')).toBeNull();
				expect(await c.chakana.accounts.verifyResetToken('a.b')).toBeNull();
			});
		});

		describe('sessions', () => {
			it('signed cookie: start, read, end', async () => {
				const c = await setup();
				const u = await addUser(c, { email: 'ana@example.com' });
				const cookies = fakeCookies();
				await c.chakana.sessions.start(cookies, u);
				expect(c.chakana.sessions.strategy).toBe('signed');
				expect(await c.chakana.sessions.read(cookies)).toMatchObject({
					id: u.id,
					email: 'ana@example.com'
				});
				await c.chakana.sessions.end(cookies);
				expect(await c.chakana.sessions.read(cookies)).toBeNull();
			});

			it('signed cookie: a forged or foreign-secret token is rejected', async () => {
				const c = await setup();
				const other = await setup({ secret: 'another-secret' });
				const u = await addUser(c, { email: 'ana@example.com' });
				const cookies = fakeCookies();
				await other.chakana.sessions.start(cookies, u);
				expect(await c.chakana.sessions.read(cookies)).toBeNull();
				cookies.jar.set('sid', 'not.a.jwt');
				expect(await c.chakana.sessions.read(cookies)).toBeNull();
			});

			it('stored: revocable, and dies with the account', async () => {
				const c = await setup({}, { stored: true });
				const u = await addUser(c, { email: 'ana@example.com' });
				const cookies = fakeCookies();
				await c.chakana.sessions.start(cookies, u);
				expect(c.chakana.sessions.strategy).toBe('stored');
				expect(await c.chakana.sessions.read(cookies)).toMatchObject({ email: 'ana@example.com' });

				await c.chakana.sessions.revokeAll(u.id);
				expect(await c.chakana.sessions.read(cookies)).toBeNull();

				await c.chakana.sessions.start(cookies, u);
				await c.backend.users.update(u.id, { isActive: false });
				expect(await c.chakana.sessions.read(cookies)).toBeNull();
			});

			it('stored: the cookie holds a random token, never the stored id', async () => {
				const c = await setup({}, { stored: true });
				const u = await addUser(c);
				const cookies = fakeCookies();
				await c.chakana.sessions.start(cookies, u);
				const token = cookies.jar.get('sid')!;
				expect(await c.backend.sessions.find(token)).toBeNull();
			});
		});

		describe('access control', () => {
			it('superusers can do everything; roles grant exactly their permissions', async () => {
				const c = await setup();
				const root = await addUser(c, { isSuperuser: true });
				const op = await addUser(c, { roles: ['operator'] });
				const plain = await addUser(c);
				expect((await c.chakana.access.of(root)).can('anything.at.all')).toBe(true);
				const operator = await c.chakana.access.of(op);
				expect(operator.can('apikeys.issue')).toBe(true);
				expect(operator.can('posts.write')).toBe(false);
				expect(operator.roles).toEqual(['operator']);
				expect((await c.chakana.access.of(plain)).can('apikeys.issue')).toBe(false);
			});

			it('resolves a session by id, then by email, and reads the database on every call', async () => {
				const c = await setup();
				const u = await addUser(c, { email: 'ana@example.com', roles: ['operator'] });
				expect(
					(await c.chakana.access.of({ id: u.id, email: 'x', firstName: '', lastName: '' })).can(
						'apikeys.issue'
					)
				).toBe(true);
				expect(
					(
						await c.chakana.access.of({ email: 'ANA@example.com', firstName: '', lastName: '' })
					).can('apikeys.issue')
				).toBe(true);
				await c.backend.users.update(u.id, { roles: [] });
				expect(
					(
						await c.chakana.access.of({ id: u.id, email: u.email, firstName: '', lastName: '' })
					).can('apikeys.issue')
				).toBe(false);
			});

			it('gives inactive and unknown accounts nothing, not even as superuser', async () => {
				const c = await setup();
				const off = await addUser(c, { isSuperuser: true, isActive: false });
				expect((await c.chakana.access.of(off)).can('x')).toBe(false);
				expect((await c.chakana.access.of(null)).active).toBe(false);
				expect(
					(
						await c.chakana.access.of({ email: 'ghost@example.com', firstName: '', lastName: '' })
					).can('x')
				).toBe(false);
			});

			it('require(): 401 without a session, 403 without the permission, custom message', async () => {
				const c = await setup();
				const plain = await addUser(c);
				await expect(c.chakana.access.require(null, 'x')).rejects.toMatchObject({ status: 401 });
				const session = { id: plain.id, email: plain.email, firstName: '', lastName: '' };
				await expect(
					c.chakana.access.require(session, 'apikeys.issue', { message: 'No podés' })
				).rejects.toMatchObject({
					status: 403,
					body: { message: 'No podés' }
				});
				await expect(c.chakana.access.requireSuperuser(session)).rejects.toMatchObject({
					status: 403
				});
			});

			it('adds the roles a person has inside a tenant, only for that tenant', async () => {
				const c = await setup({}, { tenants: true });
				const acme = await c.backend.tenants.createTenant({ slug: 'acme', name: 'Acme' });
				const globex = await c.backend.tenants.createTenant({ slug: 'globex', name: 'Globex' });
				const u = await addUser(c);
				await c.backend.tenants.setMembership({
					tenantId: acme.id,
					userId: u.id,
					roles: ['editor']
				});
				expect((await c.chakana.access.of(u)).can('posts.write')).toBe(false);
				expect((await c.chakana.access.of(u, acme.id)).can('posts.write')).toBe(true);
				expect((await c.chakana.access.of(u, globex.id)).can('posts.write')).toBe(false);
			});
		});

		describe('routes', () => {
			const locals = (user: { id?: string; email: string } | null) =>
				({ user: user && { firstName: '', lastName: '', ...user } }) as never;

			it('login: sets the session and goes home, honouring only allowed redirectTo targets', async () => {
				const c = await setup();
				await addUser(c, { email: 'ana@example.com' });
				const attempt = (redirectTo: string | null, password = 'secret123') => {
					const cookies = fakeCookies();
					const url = new URL(
						'http://localhost/login' +
							(redirectTo ? `?redirectTo=${encodeURIComponent(redirectTo)}` : '')
					);
					return {
						cookies,
						run: () =>
							c.chakana.routes.login.actions.login({
								request: form({ email: 'ana@example.com', password }),
								cookies,
								url
							} as never)
					};
				};

				const ok = attempt('/admin/users');
				expect(await redirectOf(ok.run)).toBe('/admin/users');
				expect(ok.cookies.jar.has('sid')).toBe(true);
				expect(await redirectOf(attempt(null).run)).toBe('/admin');
				expect(await redirectOf(attempt('https://evil.test').run)).toBe('/admin');
				expect(await redirectOf(attempt('//evil.test/admin').run)).toBe('/admin');
				expect(await redirectOf(attempt('/other').run)).toBe('/admin');

				const bad = attempt(null, 'wrong');
				const result = (await bad.run()) as {
					status: number;
					data: { error: string; email: string };
				};
				expect(result.status).toBe(401);
				expect(result.data).toMatchObject({
					error: 'Credenciales inválidas',
					email: 'ana@example.com'
				});
				expect(bad.cookies.jar.has('sid')).toBe(false);
			});

			it('login page bounces people who are already logged in; layout guard bounces those who are not', async () => {
				const c = await setup();
				expect(
					await redirectOf(() =>
						c.chakana.routes.login.load({ locals: locals({ email: 'a@b.c' }) } as never)
					)
				).toBe('/admin');
				expect(
					await redirectOf(() =>
						c.chakana.routes.guard({
							locals: locals(null),
							url: new URL('http://x/admin/users')
						} as never)
					)
				).toBe('/login?redirectTo=%2Fadmin%2Fusers');
				expect(
					await redirectOf(() =>
						c.chakana.routes.guard({
							locals: locals({ email: 'a@b.c' }),
							url: new URL('http://x/admin')
						} as never)
					)
				).toBeUndefined();
			});

			it('forgot password answers the same for known and unknown emails', async () => {
				const c = await setup();
				await addUser(c, { email: 'ana@example.com' });
				const ask = (email: string) =>
					c.chakana.routes.login.actions.forgotPassword({
						request: form({ email }),
						url: new URL('https://site.test/login')
					} as never);
				expect(await ask('ana@example.com')).toEqual({ forgot: true, sent: true });
				expect(await ask('ghost@example.com')).toEqual({ forgot: true, sent: true });
				expect(c.sent).toHaveLength(1);
				expect(await ask('')).toMatchObject({ status: 400 });
			});

			it('reset-password page validates the token and the form', async () => {
				const c = await setup();
				await addUser(c, { email: 'ana@example.com' });
				await c.chakana.accounts.requestPasswordReset('ana@example.com', 'https://s');
				const token = new URL(c.sent[0].url).searchParams.get('token')!;
				expect(
					await c.chakana.routes.resetPassword.load({
						url: new URL(`https://s/reset-password?token=${encodeURIComponent(token)}`)
					} as never)
				).toMatchObject({
					valid: true,
					email: 'ana@example.com'
				});
				expect(
					await c.chakana.routes.resetPassword.load({
						url: new URL('https://s/reset-password')
					} as never)
				).toMatchObject({ valid: false });

				const submit = (fields: Record<string, string>) =>
					c.chakana.routes.resetPassword.actions.default({ request: form(fields) } as never);
				expect(await submit({ token, newPassword: '', repeatPassword: '' })).toMatchObject({
					status: 400
				});
				expect(await submit({ token, newPassword: 'a', repeatPassword: 'b' })).toMatchObject({
					data: { error: 'Las contraseñas no coinciden' }
				});
				expect(await submit({ token: 'bad', newPassword: 'a', repeatPassword: 'a' })).toMatchObject(
					{ data: { error: 'El enlace es inválido o expiró' } }
				);
				expect(
					await redirectOf(() => submit({ token, newPassword: 'fresh', repeatPassword: 'fresh' }))
				).toBe('/login');
				expect(
					await c.chakana.accounts.verifyCredentials('ana@example.com', 'fresh')
				).not.toBeNull();
			});

			it('layout user: fresh photo, roles and permissions from the database', async () => {
				const c = await setup();
				const u = await addUser(c, { roles: ['operator'], photo: 'data:x' });
				expect(await c.chakana.routes.layoutUser(null)).toEqual({ user: null });
				const { user } = await c.chakana.routes.layoutUser({
					id: u.id,
					email: u.email,
					firstName: 'Una',
					lastName: 'P'
				});
				expect(user).toMatchObject({
					photo: 'data:x',
					isSuperuser: false,
					roles: ['operator'],
					permissions: ['apikeys.issue']
				});
			});

			describe('roles screen', () => {
				const act = (
					c: Awaited<ReturnType<typeof setup>>,
					name: 'create' | 'read' | 'update' | 'delete',
					who: { id?: string; email: string } | null,
					fields: Record<string, string | string[]>
				) =>
					c.chakana.routes.roles.actions[name]({
						request: form(fields),
						locals: locals(who)
					} as never) as Promise<{ status?: number; data?: { error?: string }; success?: boolean }>;

				it('needs chakana.roles.manage; superusers and anyone holding it get in', async () => {
					const c = await setup({
						roles: {
							...ROLES,
							manager: { label: 'Manager', permissions: ['chakana.roles.manage'] }
						}
					});
					const plain = await addUser(c);
					const manager = await addUser(c, { roles: ['manager'] });
					const root = await addUser(c, { isSuperuser: true });
					await expect(
						c.chakana.routes.roles.load({
							url: new URL('http://x/'),
							locals: locals(null)
						} as never)
					).rejects.toMatchObject({ status: 401 });
					await expect(
						c.chakana.routes.roles.load({
							url: new URL('http://x/'),
							locals: locals(plain)
						} as never)
					).rejects.toMatchObject({ status: 403 });
					await expect(act(c, 'create', plain, { key: 'x', label: 'X' })).rejects.toMatchObject({
						status: 403
					});
					for (const who of [manager, root])
						expect(
							await c.chakana.routes.roles.load({
								url: new URL('http://x/'),
								locals: locals(who)
							} as never)
						).toMatchObject({ roles: expect.any(Array) });
				});

				it('`?id=` loads the one role an edit form needs, under the same key as the list', async () => {
					const c = await setup();
					const root = await addUser(c, { isSuperuser: true });
					await c.chakana.roles.create({
						key: 'writer',
						label: 'Writer',
						permissions: ['posts.write']
					});
					const one = (await c.chakana.routes.roles.load({
						url: new URL('http://x/?id=writer'),
						locals: locals(root)
					} as never)) as { roles: { id: string; label: string } };
					expect(one.roles).toMatchObject({ id: 'writer', label: 'Writer' });
					await expect(
						c.chakana.routes.roles.load({
							url: new URL('http://x/?id=nope'),
							locals: locals(root)
						} as never)
					).rejects.toMatchObject({ status: 404 });
				});

				it('lists every role, built-in and custom, with the permissions that exist to pick from', async () => {
					const c = await setup();
					const root = await addUser(c, { isSuperuser: true });
					await c.chakana.roles.create({
						key: 'writer',
						label: 'Writer',
						permissions: ['posts.write']
					});
					const data = (await c.chakana.routes.roles.load({
						url: new URL('http://x/'),
						locals: locals(root)
					} as never)) as {
						roles: Array<{ id: string; key: string; builtIn: boolean }>;
						permissionOptions: Array<{ value: string }>;
					};
					expect(data.roles.map((r) => [r.id, r.builtIn])).toEqual([
						['operator', true],
						['editor', true],
						['writer', false]
					]);
					expect(data.permissionOptions.map((p) => p.value)).toEqual([
						'chakana.users.manage',
						'chakana.roles.manage',
						'apikeys.issue',
						'posts.write'
					]);
				});

				it('creates, reads, updates and deletes a custom role, answering the reasons it refuses', async () => {
					const c = await setup();
					const root = await addUser(c, { isSuperuser: true });
					expect(
						await act(c, 'create', root, {
							key: 'writer',
							label: 'Writer',
							permissions: ['posts.write']
						})
					).toEqual({ success: true });
					expect(await act(c, 'create', root, { key: 'writer', label: 'Again' })).toMatchObject({
						status: 409
					});
					expect(await act(c, 'create', root, { key: 'Bad Key', label: 'X' })).toMatchObject({
						status: 400
					});
					expect(
						await act(c, 'create', root, { key: 'typo', label: 'T', permissions: ['posts.writ'] })
					).toMatchObject({ status: 400, data: { error: expect.stringContaining('posts.write') } });
					expect(await act(c, 'read', root, { id: 'writer' })).toMatchObject({
						role: { id: 'writer', label: 'Writer', builtIn: false }
					});
					expect(await act(c, 'read', root, { id: 'ghost' })).toMatchObject({ status: 404 });
					expect(
						await act(c, 'update', root, {
							id: 'writer',
							label: 'Redactor',
							permissions: JSON.stringify(['posts.write', 'apikeys.issue'])
						})
					).toEqual({ success: true });
					expect(await c.chakana.roles.get('writer')).toMatchObject({
						label: 'Redactor',
						permissions: ['posts.write', 'apikeys.issue']
					});
					expect(await act(c, 'update', root, { id: 'editor', label: 'Hacked' })).toMatchObject({
						status: 400
					});
					expect(await act(c, 'update', root, { id: 'ghost', label: 'X' })).toMatchObject({
						status: 404
					});
					expect(await act(c, 'delete', root, { id: 'editor' })).toMatchObject({ status: 400 });
					expect(await act(c, 'delete', root, { id: 'writer' })).toEqual({ success: true });
					expect(await act(c, 'delete', root, { id: 'writer' })).toMatchObject({ status: 404 });
				});

				it('refuses to delete a role somebody still has', async () => {
					const c = await setup();
					const root = await addUser(c, { isSuperuser: true });
					await c.chakana.roles.create({ key: 'writer', label: 'Writer', permissions: [] });
					await addUser(c, { roles: ['writer'] });
					expect(await act(c, 'delete', root, { id: 'writer' })).toMatchObject({ status: 409 });
				});

				it('a role created in the screen can be given to someone in the users screen, and grants what it says', async () => {
					const c = await setup();
					const root = await addUser(c, { isSuperuser: true });
					const target = await addUser(c);
					await act(c, 'create', root, {
						key: 'writer',
						label: 'Writer',
						permissions: JSON.stringify(['posts.write'])
					});
					const options = (
						(await c.chakana.routes.users.load({
							url: new URL('http://x/'),
							locals: locals(root)
						} as never)) as { roleOptions: Array<{ value: string }> }
					).roleOptions;
					expect(options.map((o) => o.value)).toEqual(['operator', 'editor', 'writer']);
					await c.chakana.routes.users.actions.update({
						request: form({ id: target.id, firstName: 'Una', isActive: 'on', roles: ['writer'] }),
						locals: locals(root)
					} as never);
					expect(
						(
							await c.chakana.access.of({
								id: target.id,
								email: target.email,
								firstName: '',
								lastName: ''
							})
						).can('posts.write')
					).toBe(true);
					await c.chakana.routes.users.actions.update({
						request: form({
							id: target.id,
							firstName: 'Una',
							isActive: 'on',
							roles: ['nonexistent']
						}),
						locals: locals(root)
					} as never);
					expect((await c.chakana.users.findById(target.id))?.roles).toEqual([]);
				});
			});

			describe('users screen', () => {
				it('needs chakana.users.manage by default; the legacy open mode lets any logged-in person in', async () => {
					const strict = await setup();
					const plain = await addUser(strict);
					await expect(
						strict.chakana.routes.users.load({
							url: new URL('http://x/'),
							locals: locals(null)
						} as never)
					).rejects.toMatchObject({ status: 401 });
					await expect(
						strict.chakana.routes.users.load({
							url: new URL('http://x/'),
							locals: locals(plain)
						} as never)
					).rejects.toMatchObject({ status: 403 });

					const open_ = await setup({ usersAdmin: { openToAuthenticated: true } });
					const p = await addUser(open_);
					expect(
						await open_.chakana.routes.users.load({
							url: new URL('http://x/'),
							locals: locals(p)
						} as never)
					).toMatchObject({ canManageAccess: false });
				});

				it('lists users WITHOUT their password hashes', async () => {
					const c = await setup();
					const root = await addUser(c, { isSuperuser: true });
					await addUser(c);
					const data = (await c.chakana.routes.users.load({
						url: new URL('http://x/'),
						locals: locals(root)
					} as never)) as { users: Array<Record<string, unknown>> };
					expect(data.users).toHaveLength(2);
					for (const u of data.users) expect(u).not.toHaveProperty('passwordHash');
					const one = (await c.chakana.routes.users.load({
						url: new URL(`http://x/?id=${root.id}`),
						locals: locals(root)
					} as never)) as { users: Record<string, unknown> };
					expect(one.users).not.toHaveProperty('passwordHash');
					await expect(
						c.chakana.routes.users.load({
							url: new URL('http://x/?id=nope'),
							locals: locals(root)
						} as never)
					).rejects.toMatchObject({ status: 404 });
				});

				it('only superusers can grant superuser or roles', async () => {
					const c = await setup({ usersAdmin: { openToAuthenticated: true } });
					const root = await addUser(c, { isSuperuser: true });
					const plain = await addUser(c);
					const create = (who: typeof root, email: string) =>
						c.chakana.routes.users.actions.create({
							request: form({
								firstName: 'N',
								lastName: 'M',
								email,
								password: 'pw',
								isSuperuser: 'on',
								roles: ['operator', 'bogus']
							}),
							locals: locals(who)
						} as never);

					expect(await create(plain, 'a@example.com')).toEqual({ success: true });
					expect(await c.backend.users.findByEmail('a@example.com')).toMatchObject({
						isSuperuser: false,
						roles: []
					});

					expect(await create(root, 'b@example.com')).toEqual({ success: true });
					const granted = await c.backend.users.findByEmail('b@example.com');
					expect(granted?.isSuperuser).toBe(true);
					expect(granted?.roles).toEqual(['operator']);
				});

				it('create: validates fields and reports duplicate emails', async () => {
					const c = await setup({ usersAdmin: { openToAuthenticated: true } });
					const root = await addUser(c, { isSuperuser: true });
					const create = (fields: Record<string, string>) =>
						c.chakana.routes.users.actions.create({
							request: form(fields),
							locals: locals(root)
						} as never);
					expect(await create({ firstName: 'A' })).toMatchObject({ status: 400 });
					const ok = { firstName: 'A', lastName: 'B', email: 'dup@example.com', password: 'pw' };
					expect(await create(ok)).toEqual({ success: true });
					expect(await create({ ...ok, email: 'DUP@example.com' })).toMatchObject({
						status: 409,
						data: { error: 'El email ya está en uso' }
					});
					expect(
						await c.chakana.accounts.verifyCredentials('dup@example.com', 'pw')
					).not.toBeNull();
				});

				it('update: edits fields, never lets superusers demote themselves, and reports taken emails', async () => {
					const c = await setup({ usersAdmin: { openToAuthenticated: true } });
					const root = await addUser(c, { isSuperuser: true, email: 'root@example.com' });
					const other = await addUser(c, { email: 'other@example.com' });
					const update = (id: string, fields: Record<string, string | string[]>) =>
						c.chakana.routes.users.actions.update({
							request: form({ id, ...fields }),
							locals: locals(root)
						} as never);

					expect(await update('', {})).toMatchObject({ status: 400 });
					expect(await update('nope', {})).toMatchObject({ status: 404 });

					// Own account: the superuser flag is untouched even though the form omits it.
					await update(root.id, { firstName: 'Rooty', isActive: 'on' });
					expect(await c.backend.users.findById(root.id)).toMatchObject({
						firstName: 'Rooty',
						isSuperuser: true
					});

					await update(other.id, {
						firstName: 'Otto',
						isActive: 'on',
						isSuperuser: 'on',
						roles: ['editor']
					});
					expect(await c.backend.users.findById(other.id)).toMatchObject({
						firstName: 'Otto',
						isSuperuser: true,
						roles: ['editor'],
						isActive: true
					});

					// A missing isActive means "unchecked".
					await update(other.id, {});
					expect((await c.backend.users.findById(other.id))?.isActive).toBe(false);

					expect(await update(other.id, { email: 'root@example.com' })).toMatchObject({
						status: 409
					});
				});

				it('deactivate: blocks login and ends stored sessions', async () => {
					const c = await setup({ usersAdmin: { openToAuthenticated: true } }, { stored: true });
					const root = await addUser(c, { isSuperuser: true });
					const target = await addUser(c, { email: 'target@example.com' });
					const cookies = fakeCookies();
					await c.chakana.sessions.start(cookies, target);
					await c.chakana.routes.users.actions.deactivate({
						request: form({ id: target.id }),
						locals: locals(root)
					} as never);
					expect(await c.chakana.sessions.read(cookies)).toBeNull();
					expect(
						await c.chakana.accounts.verifyCredentials('target@example.com', 'secret123')
					).toBeNull();
					expect(
						await c.chakana.routes.users.actions.deactivate({
							request: form({ id: 'nope' }),
							locals: locals(root)
						} as never)
					).toMatchObject({ status: 404 });
				});

				it('changePassword: validates, checks the current password, then logs the person out', async () => {
					const c = await setup();
					const u = await addUser(c, { email: 'ana@example.com' });
					const run = (fields: Record<string, string>, who: typeof u | null = u) => {
						const cookies = fakeCookies();
						cookies.jar.set('sid', 'x');
						return {
							cookies,
							call: () =>
								c.chakana.routes.users.actions.changePassword({
									request: form(fields),
									locals: locals(who),
									cookies
								} as never)
						};
					};
					expect(await run({}, null).call()).toMatchObject({ status: 401 });
					expect(await run({ currentPassword: 'secret123' }).call()).toMatchObject({ status: 400 });
					expect(
						await run({
							currentPassword: 'secret123',
							newPassword: 'a',
							repeatPassword: 'b'
						}).call()
					).toMatchObject({ data: { error: 'Las contraseñas no coinciden' } });
					expect(
						await run({ currentPassword: 'wrong', newPassword: 'a', repeatPassword: 'a' }).call()
					).toMatchObject({ data: { error: 'La contraseña actual es incorrecta' } });

					const good = run({
						currentPassword: 'secret123',
						newPassword: 'newpass',
						repeatPassword: 'newpass'
					});
					expect(await redirectOf(good.call)).toBe('/login');
					expect(good.cookies.jar.has('sid')).toBe(false);
					expect(
						await c.chakana.accounts.verifyCredentials('ana@example.com', 'newpass')
					).not.toBeNull();
				});

				it('resetPassword (admin): emails a link to someone else, never to yourself or an inactive account', async () => {
					const c = await setup();
					const me = await addUser(c, { email: 'me@example.com' });
					const them = await addUser(c, { email: 'them@example.com' });
					const off = await addUser(c, { email: 'off@example.com', isActive: false });
					const run = (id: string, who: typeof me | null = me) =>
						c.chakana.routes.users.actions.resetPassword({
							request: form({ id }),
							locals: locals(who),
							url: new URL('https://site.test/admin')
						} as never);
					expect(await run(them.id, null)).toMatchObject({ status: 401 });
					expect(await run('')).toMatchObject({ status: 400 });
					expect(await run('nope')).toMatchObject({ status: 404 });
					expect(await run(me.id)).toMatchObject({ status: 400 });
					expect(await run(off.id)).toMatchObject({ status: 400 });
					expect(await run(them.id)).toEqual({ success: true });
					expect(c.sent.map((s) => s.email)).toEqual(['them@example.com']);
				});
			});

			it('register: closed by default, creates a logged-in reader when open', async () => {
				const closed = await setup();
				await expect(
					(async () => closed.chakana.routes.register.load({ locals: locals(null) } as never))()
				).rejects.toMatchObject({ status: 404 });

				const c = await setup({ registration: { enabled: true, defaultRoles: [] } });
				const cookies = fakeCookies();
				const go = (fields: Record<string, string>) =>
					c.chakana.routes.register.actions.default({ request: form(fields), cookies } as never);
				expect(await go({ email: 'x@example.com' })).toMatchObject({ status: 400 });
				const good = { email: 'new@example.com', password: 'pw', firstName: 'N', lastName: 'M' };
				expect(await redirectOf(() => go(good))).toBe('/admin');
				expect(cookies.jar.has('sid')).toBe(true);
				expect(await go(good)).toMatchObject({ status: 409 });
			});
		});

		describe('plugin', () => {
			it('declares its permission and admin menu entry for pacha', async () => {
				const c = await setup();
				expect(c.chakana.plugin.name).toBe('chakana');
				expect(c.chakana.plugin.permissions?.map((p) => p.key)).toEqual([
					'chakana.users.manage',
					'chakana.roles.manage'
				]);
				expect(c.chakana.plugin.adminNav?.[0]).toMatchObject({
					href: '/admin/users',
					permission: 'chakana.users.manage'
				});
				expect(c.chakana.plugin.adminNav?.[1]).toMatchObject({
					href: '/admin/roles',
					permission: 'chakana.roles.manage'
				});
			});

			it('its hook puts the session user in locals', async () => {
				const c = await setup();
				const u = await addUser(c, { email: 'ana@example.com' });
				const cookies = fakeCookies();
				await c.chakana.sessions.start(cookies, u);
				const event = { cookies, locals: {} as Record<string, unknown> };
				await c.chakana.handle({ event: event as never, resolve: async () => new Response('ok') });
				expect(event.locals.user).toMatchObject({ email: 'ana@example.com' });

				const anon = { cookies: fakeCookies(), locals: {} as Record<string, unknown> };
				await c.chakana.handle({ event: anon as never, resolve: async () => new Response('ok') });
				expect(anon.locals.user).toBeNull();
			});
		});
	});
}
