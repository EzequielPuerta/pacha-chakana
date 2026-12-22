import type { CollectionNames, StorageOverride } from '@pacha-cms/core';
import type { CollectionFactory } from '@pacha-cms/core/collections';
import type { RoleDefinition } from '../types.js';
import type { HasherOption } from './security/passwordHasher.js';

/** The first superuser. The values may be missing (an environment variable nobody defined): chakana then refuses to start the account. */
export interface SuperAdmin {
	email?: string;
	password?: string;
	photo?: string | null;
}

export interface ChakanaConfig {
	/** Where chakana keeps users, sessions and tenants. Give it only to make chakana use another database than the rest. @default the `collections` of `createPacha` */
	collections?: CollectionFactory;
	/** The real names of the collections, when not the ones chakana asks for: `{ chakana_users: 'users' }`, or a function such as `(name) => name.replace(/^chakana_/, '')`. @default none */
	names?: CollectionNames;
	/** A different place for one of chakana's systems, when it must not follow the rest. @default none */
	storage?: {
		users?: StorageOverride;
		roles?: StorageOverride;
		sessions?: StorageOverride;
		tenants?: StorageOverride;
	};
	/** How a login is remembered. */
	sessions?: {
		/**
		 * `true`: the session lives on the server (collection `chakana_sessions`), so it can be ended at any time, for example when an account is deactivated.
		 * `false`: a signed cookie, with no lookup per request, that cannot be ended before it expires.
		 * @default false
		 */
		revocable?: boolean;
	};
	/** Organisations that people belong to, each with its own roles. */
	tenants?: {
		/** `true` creates the tenants system (collections `chakana_tenants` and `chakana_memberships`). Without it chakana knows nothing about organisations. */
		enabled: boolean;
	};
	/** Signs session cookies and reset links. A function is called lazily, so it may read `$env/dynamic/private`. */
	secret: string | (() => string);
	/**
	 * The built-in roles: each a label and the permissions it grants (`'*'` for all). A person's permissions are the union of their roles'.
	 * They come from code, so they cannot be edited from the roles screen; administrators create their own roles there, and plugins can ship
	 * roles too (`definePlugin({ roles })`). Every permission named here must exist, or the app refuses to start.
	 * @example { editor: { label: 'Editor', permissions: ['harawi.documents.write', 'khipu.datasets.write'] } }
	 * @default {}
	 */
	roles?: Record<string, RoleDefinition>;
	/** The session cookie. Every field is optional. */
	cookie?: {
		/** @default 'chakana_session' */
		name?: string;
		/** Seconds. @default 86400 (24 hours) */
		maxAge?: number;
		/** Share the login with subdomains, e.g. `.example.com`. */
		domain?: string;
		/** @default true. Pass `!dev` in a SvelteKit app. May be a function. */
		secure?: boolean | (() => boolean);
		/** @default 'lax' */
		sameSite?: 'lax' | 'strict';
	};
	/** Where chakana's pages live in your app; used for redirects and the admin menu entry. Every field is optional. */
	paths?: {
		/** The login page. @default '/login' */
		login?: string;
		/** Where a successful login lands by default. @default '/' */
		home?: string;
		/** Where the users screen lives, for the admin menu entry. @default '/admin/users' */
		adminUsers?: string;
		/** Where the roles screen lives, for the admin menu entry. @default '/admin/roles' */
		adminRoles?: string;
		/** Path prefixes a `?redirectTo=` may point at. @default any local path */
		allowedRedirectPrefixes?: string[];
	};
	/** Lets visitors create their own account (readers of a public site). Closed by default. */
	registration?: {
		enabled: boolean;
		/** Roles a new account gets. @default none */
		defaultRoles?: string[];
	};
	/** Password recovery by a signed single-use link. */
	passwordReset?: {
		/** Seconds the link stays valid. @default 1800 (30 minutes) */
		ttlSeconds?: number;
		/** How the link reaches the person. Without it the link is printed to the server console. */
		send?: (email: string, resetUrl: string) => Promise<void> | void;
	};
	/**
	 * The first superuser. Give it and chakana creates the account on the first request (or promotes it, if the email already exists), so
	 * nobody has to call `seedSuperAdmin()`. Pass an object, or a function when the values must be read later than the module loads
	 * (`() => ({ email: env.ADMIN_EMAIL, … })`). There is deliberately no default password: with no email or no password, requests fail
	 * with a message saying so, instead of leaving an account with a well-known one.
	 * @example { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }
	 * @default none: no superuser is created
	 */
	superAdmin?: SuperAdmin | (() => SuperAdmin);
	usersAdmin?: {
		/**
		 * `false` (default): managing users needs the `chakana.users.manage` permission.
		 * `true`: any logged-in person may list and edit users, but only superusers grant access.
		 * Exists so an app that always worked this way can adopt chakana without changing who can do what.
		 */
		openToAuthenticated?: boolean;
	};
	/**
	 * How passwords are hashed: an algorithm by name (`'scrypt'`, `'pbkdf2'` or `'argon2id'`, the last one on Node 24.7 or newer), a name with its cost
	 * (`{ algorithm: 'argon2id', memoryKiB: 65536 }`), or your own `{ hash, verify }` to keep a format you already have. Hashes of every algorithm
	 * chakana knows keep working when you change it, and people move to the new one the next time they sign in. Use the algorithm the other
	 * service that checks passwords (a backend in Python, say) understands: the hashes are standard `$algorithm$…` strings.
	 * @example 'argon2id'
	 * @default 'scrypt'
	 */
	hasher?: HasherOption;
}
