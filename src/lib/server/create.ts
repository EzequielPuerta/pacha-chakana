import {
	AuthorizerSystem,
	checkOptions,
	composition,
	definePlugin,
	msg,
	provide,
	suggest
} from '@pacha-cms/core';
import type { Plugin, SystemProvider } from '@pacha-cms/core';
import type { Handle } from '@sveltejs/kit';
import { RoleSystem, RoleSystemImplementation } from './systems/roles.js';
import { SessionRecords } from './systems/shared/session-records.js';
import { TenantSystem, TenantSystemImplementation } from './systems/tenants.js';
import { UserSystem, UserSystemImplementation } from './systems/users.js';
import { AccountSystem, AccountSystemImplementation } from './systems/accounts.js';
import { AccessSystem, AccessSystemImplementation } from './systems/access.js';
import { chakanaMessages } from '../messages/index.js';
import type { ChakanaT } from '../messages/index.js';
import type { ChakanaConfig } from './config.js';
import { createHasher } from './security/passwordHasher.js';
import { createRoutes } from './routes/index.js';
import { SessionSystem, SessionSystemImplementation } from './systems/sessions.js';
import { PERMISSIONS } from './permissions.js';

function lazy<T>(value: T | (() => T)): () => T {
	return typeof value === 'function' ? (value as () => T) : () => value;
}

/**
 * Builds the users, roles, permissions and sign-in plugin. Everything stateful lives in collections, so the same code runs on
 * memory, SQLite and Mongo, and moving it is changing the `collections` you give to `createPacha`.
 *
 * Required: `secret`. Everything else has a default.
 *
 * @example
 * const chakana = createChakana({
 *   secret: () => env.AUTH_SECRET!,
 *   roles: { editor: { label: 'Editor', permissions: ['harawi.documents.write'] } }
 * });
 * const pacha = createPacha({ plugins: [chakana], collections });
 */
export function createChakana(config: ChakanaConfig) {
	checkOptions('createChakana', config, {
		secret: {
			required:
				'signs sessions and reset links: a string, or a function such as () => env.AUTH_SECRET'
		},
		collections: {},
		names: {},
		storage: {
			fields: {
				users: { fields: { collections: {}, blobs: {}, names: {} } },
				roles: { fields: { collections: {}, blobs: {}, names: {} } },
				sessions: { fields: { collections: {}, blobs: {}, names: {} } },
				tenants: { fields: { collections: {}, blobs: {}, names: {} } }
			}
		},
		sessions: { fields: { revocable: {} } },
		tenants: {
			fields: {
				enabled: { required: 'true to create the tenants system, false to leave organisations out' }
			}
		},
		roles: {
			each: {
				fields: {
					label: { required: 'the name shown for the role' },
					permissions: { required: "a list of permission keys, or ['*'] for all" }
				}
			}
		},
		cookie: { fields: { name: {}, maxAge: {}, domain: {}, secure: {}, sameSite: {} } },
		paths: {
			fields: { login: {}, home: {}, adminUsers: {}, adminRoles: {}, allowedRedirectPrefixes: {} }
		},
		registration: {
			fields: {
				enabled: {
					required: 'true to let visitors create their own account, false to keep sign-up closed'
				},
				defaultRoles: {}
			}
		},
		passwordReset: { fields: { ttlSeconds: {}, send: {} } },
		superAdmin: {},
		usersAdmin: { fields: { openToAuthenticated: {} } },
		hasher: {}
	});
	const hasher = createHasher(config.hasher);
	const secret = lazy(config.secret);
	const revocable = config.sessions?.revocable ?? false;
	const tenantsEnabled = config.tenants?.enabled ?? false;
	const paths = {
		login: config.paths?.login ?? '/login',
		home: config.paths?.home ?? '/',
		adminUsers: config.paths?.adminUsers ?? '/admin/users',
		adminRoles: config.paths?.adminRoles ?? '/admin/roles',
		allowedRedirectPrefixes: config.paths?.allowedRedirectPrefixes ?? ['/']
	};

	// The systems exist once createPacha has built them; the getters of what this returns read them from there.
	const host = composition('chakana');
	// What chakana says, in the language of the request being served: asked of `pacha` when it is needed, not when this runs.
	const t: ChakanaT = (key, ...args) => host.pacha.scoped(chakanaMessages)(key, ...args);

	// With `superAdmin` configured, the first superuser is created on the first request. A failure is not remembered: the next request tries again.
	let seeding: Promise<void> | null = null;
	const seedSuperAdmin = () =>
		(seeding ??= host.pacha
			.system(AccountSystem)
			.seedSuperAdmin()
			.catch((error) => {
				seeding = null;
				throw error;
			}));

	const handle: Handle = async ({ event, resolve }) => {
		if (config.superAdmin) await seedSuperAdmin();
		event.locals.user = await host.pacha.system(SessionSystem).read(event.cookies);
		return resolve(event);
	};

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const systems: SystemProvider<any>[] = [
		provide(UserSystem, ({ collections }) => new UserSystemImplementation(collections)),
		provide(
			SessionSystem,
			({ collections, system }) =>
				new SessionSystemImplementation({
					users: system(UserSystem),
					records: revocable ? new SessionRecords(collections) : undefined,
					secret,
					name: config.cookie?.name ?? 'chakana_session',
					maxAge: config.cookie?.maxAge ?? 60 * 60 * 24,
					domain: config.cookie?.domain,
					secure: lazy(config.cookie?.secure ?? true),
					sameSite: config.cookie?.sameSite ?? 'lax'
				})
		),
		...(tenantsEnabled
			? [provide(TenantSystem, ({ collections }) => new TenantSystemImplementation(collections))]
			: []),
		provide(
			AccountSystem,
			({ system }) =>
				new AccountSystemImplementation({
					users: system(UserSystem),
					hasher,
					secret,
					superAdmin: config.superAdmin === undefined ? undefined : lazy(config.superAdmin),
					resetTtlSeconds: config.passwordReset?.ttlSeconds ?? 60 * 30,
					sendReset: config.passwordReset?.send,
					resetPath: '/reset-password',
					registration: {
						enabled: config.registration?.enabled ?? false,
						defaultRoles: config.registration?.defaultRoles ?? []
					}
				})
		),
		provide(RoleSystem, ({ collections, system, permissions, roles: shipped }) => {
			const known = permissions().map((permission) => permission.key);
			const builtIn = Object.entries(config.roles ?? {}).map(([key, role]) => ({
				key,
				label: role.label,
				permissions: role.permissions
			}));
			for (const role of builtIn) {
				if (shipped().some((other) => other.key === role.key))
					throw new Error(
						`Role "${role.key}" is defined in createChakana({ roles }) and also shipped by a plugin.`
					);
				for (const permission of role.permissions) {
					if (permission === '*' || known.includes(permission)) continue;
					const hint = suggest(permission, known);
					throw new Error(
						`Role "${role.key}" of createChakana({ roles }) grants "${permission}", which no plugin declares.${hint ? ` Did you mean "${hint}"?` : ''}`
					);
				}
			}
			return new RoleSystemImplementation(collections, {
				builtIn: [...builtIn, ...shipped()],
				knownPermissions: () => permissions().map((permission) => permission.key),
				users: system(UserSystem),
				tenants: tenantsEnabled ? system(TenantSystem) : undefined
			});
		}),
		provide(
			AccessSystem,
			({ system }) =>
				new AccessSystemImplementation({
					users: system(UserSystem),
					tenants: tenantsEnabled ? system(TenantSystem) : undefined,
					roles: system(RoleSystem),
					t
				})
		),
		// "May this person do this?" for every plugin that protects something (yuyay's log, say), answered from the roles.
		provide(AuthorizerSystem, ({ system }) => ({
			can: async (user, permission) =>
				(
					await system(AccessSystem).of({
						id: user.id,
						email: user.email,
						firstName: '',
						lastName: ''
					})
				).can(permission)
		}))
	];

	// The `load` and `actions` of chakana's screens are not a system (nothing is stored): they are built from the systems, once.
	const routes = host.lazy((pacha) =>
		createRoutes({
			emit: (type, data) => pacha.emit(type, data, 'chakana.routes'),
			users: pacha.system(UserSystem),
			roles: pacha.system(RoleSystem),
			permissions: () => pacha.permissions(),
			accounts: pacha.system(AccountSystem),
			sessions: pacha.system(SessionSystem),
			access: pacha.system(AccessSystem),
			hasher,
			t,
			paths,
			openUsersAdmin: config.usersAdmin?.openToAuthenticated ?? false
		})
	);

	const plugin: Plugin = definePlugin({
		name: 'chakana',
		messages: chakanaMessages,
		handle,
		permissions: [
			{ key: PERMISSIONS.manageUsers, label: msg(chakanaMessages, 'permissions.manageUsers') },
			{ key: PERMISSIONS.manageRoles, label: msg(chakanaMessages, 'permissions.manageRoles') }
		],
		adminNav: [
			{
				label: msg(chakanaMessages, 'nav.users'),
				href: paths.adminUsers,
				permission: PERMISSIONS.manageUsers,
				order: 90
			},
			{
				label: msg(chakanaMessages, 'nav.roles'),
				href: paths.adminRoles,
				permission: PERMISSIONS.manageRoles,
				order: 91
			}
		],
		storage: { collections: config.collections, names: config.names, systems: config.storage },
		onCompose: host.bind,
		systems
	});

	return {
		plugin,
		handle,
		/** What chakana says, in the language of the request being served. */
		t,
		/** The systems, available once the plugin has been composed by `createPacha`. Also reachable with `pacha.system(UserSystem)` and the other tokens. */
		get users() {
			return host.pacha.system(UserSystem);
		},
		get roles() {
			return host.pacha.system(RoleSystem);
		},
		get sessions() {
			return host.pacha.system(SessionSystem);
		},
		get accounts() {
			return host.pacha.system(AccountSystem);
		},
		get access() {
			return host.pacha.system(AccessSystem);
		},
		/** The ready-made `load` and `actions` of chakana's screens: `export const { load, actions } = chakana.routes.login;`. */
		get routes() {
			return routes();
		},
		/** `undefined` unless `tenants: { enabled: true }`. */
		get tenants() {
			return tenantsEnabled ? host.pacha.system(TenantSystem) : undefined;
		}
	};
}

export type Chakana = ReturnType<typeof createChakana>;
