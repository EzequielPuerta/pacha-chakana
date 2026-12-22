<p align="center"><img src="assets/logo.png" alt="@pacha-cms/chakana" width="200" /></p>

# @pacha-cms/chakana

[![npm](https://img.shields.io/npm/v/@pacha-cms/chakana?label=npm&logo=npm&logoColor=white)](https://www.npmjs.com/package/@pacha-cms/chakana)
[![GitHub release (latest by date)](https://img.shields.io/github/v/release/EzequielPuerta/pacha-chakana?label=Latest%20Release&display_name=tag&logo=github&logoColor=white)](https://github.com/EzequielPuerta/pacha-chakana/releases/latest)
![GitHub License](https://img.shields.io/github/license/EzequielPuerta/pacha-chakana?label=License&logo=github&logoColor=white)
[![CI](https://img.shields.io/github/actions/workflow/status/EzequielPuerta/pacha-chakana/ci.yml?branch=main&label=CI&logo=githubactions&logoColor=white)](https://github.com/EzequielPuerta/pacha-chakana/actions/workflows/ci.yml)
[![CodeQL](https://img.shields.io/github/actions/workflow/status/EzequielPuerta/pacha-chakana/codeql.yml?branch=main&label=CodeQL&logo=github&logoColor=white)](https://github.com/EzequielPuerta/pacha-chakana/actions/workflows/codeql.yml)

Users, roles, permissions and authentication for SvelteKit. A plugin for [pacha](https://github.com/EzequielPuerta/pacha).

- **Any database:** its systems (users, sessions, tenants) are written once on top of pacha's `Collection`, so they run on memory, SQLite, Mongo or any collection adapter. There is one implementation of each, not one per database: moving to another database is changing the `collections` you give to `createPacha`.
- **Sessions:** a signed cookie (no lookup per request) or, with `sessions: { revocable: true }`, stored sessions you can end at any time.
- **Roles and permissions:** plugins declare permissions in code; roles combine them. Some roles are internal (built-in, from code), and administrators create more in a roles screen. The superuser passes every check, and permissions are read from the database on each check, so revoking something applies immediately.
- **Optional tenants:** `tenants: { enabled: true }` and a person's roles inside an organization add to their global ones.
- **Tells the hooks what happens:** logins, failed logins (by email, never the password), logouts, sign-ups and password changes are reported as events (`chakana.login`, `chakana.login-failed`…), and the password hash is a `sensitive` field, so an audit trail such as [@pacha-cms/yuyay](https://github.com/EzequielPuerta/pacha-yuyay) records them without ever seeing a secret.
- **Public site with or without login:** `registration: { enabled: true }` lets readers create an account.
- **Ready-made screens:** login, password recovery, sign-up and user administration (built with [viracocha](https://github.com/EzequielPuerta/viracocha)).

## Install

```bash
pnpm add @pacha-cms/core @pacha-cms/chakana @pacha-cms/adapter-sqlite     # @pacha-cms/adapter-sqlite or @pacha-cms/adapter-mongoose: where the data lives
pnpm add viracocha daisyui        # optional: only for the ready-made screens
```

## Usage

```ts
// src/lib/server/auth.ts
import { createPacha } from '@pacha-cms/core';
import { createChakana } from '@pacha-cms/chakana';
import { sqliteCollections } from '@pacha-cms/adapter-sqlite';

export const chakana = createChakana({
	secret: () => env.AUTH_SECRET!, // read only when used
	roles: { editor: { label: 'Editor', permissions: ['posts.write'] } },
	paths: { login: '/login', home: '/admin', allowedRedirectPrefixes: ['/admin'] },
	superAdmin: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }
});
// chakana keeps its data in collections named chakana_users, chakana_sessions…
export const pacha = createPacha({ plugins: [chakana], collections: sqliteCollections(db) });
```

```ts
// src/hooks.server.ts
export const handle = sequence(pacha.handle /*, your handlers */);

// src/routes/login/+page.server.ts
export const { load, actions } = chakana.routes.login;

// src/routes/login/+page.svelte
<LoginForm {form} />   // import { LoginForm } from '@pacha-cms/chakana/client'
```

And declare `user: SessionUser | null` in `App.Locals` (in `src/app.d.ts`; `import type { SessionUser } from '@pacha-cms/chakana'`), as the [quick start](https://github.com/EzequielPuerta/pacha/blob/main/docs/quick-start.md) shows.

Ready-made routes exist for `login`, `logout`, `resetPassword`, `register`, `users` (CRUD), `guard` (the admin layout) and `layoutUser` (the user's data for the root layout).

## Options

`createChakana(options)` requires `secret`; storage comes from `createPacha({ collections })`, and everything else has a default.

| Option | Required | Default | What it does |
|---|---|---|---|
| `secret` | yes | | Signs session cookies and reset links: a string, or a function such as `() => env.AUTH_SECRET!` that is read only when used. |
| `collections` | | pacha's | Give it only to make chakana use another database than the rest: a `CollectionFactory`. |
| `names` | | none | The real names of the collections, instead of `chakana_users`, `chakana_sessions`, `chakana_tenants` and `chakana_memberships`: an exact map, or a function such as `(name) => name.replace(/^chakana_/, '')`. |
| `storage` | | none | `{ users, roles, sessions, tenants }`, each `{ collections?, names? }`: a different place, or other names, for one system. |
| `sessions` | | signed cookie | `{ revocable: true }` keeps sessions on the server (collection `chakana_sessions`), so they can be ended at any time. |
| `tenants` | | off | `{ enabled: true }` creates the tenants system: roles inside an organization add to a person's global ones. |
| `roles` | | `{}` | The built-in roles: `{ editor: { label: 'Editor', permissions: ['harawi.documents.write'] } }`. Use `'*'` for all permissions. Every permission named must exist, or the app refuses to start. They come from code, so the roles screen lists them but cannot change them; plugins can ship roles too. |
| `cookie` | | see below | `{ name, maxAge, domain, secure, sameSite }`. Defaults: `chakana_session`, 24 hours, no domain, secure, `lax`. Pass `secure: !dev` in a SvelteKit app. |
| `paths` | | see below | `{ login, home, adminUsers, adminRoles, allowedRedirectPrefixes }`. Defaults: `/login`, `/`, `/admin/users`, `/admin/roles`, any local path. |
| `registration` | | closed | `{ enabled: true, defaultRoles }` lets visitors create their own account. |
| `passwordReset` | | 30 minutes | `{ ttlSeconds, send }`. `send(email, url)` delivers the link; without it the link is printed to the server console. |
| `superAdmin` | | none | `{ email, password }`, or a function that returns it: the first superuser, created on the first request (or promoted if the email exists), so nobody has to call `seedSuperAdmin()`. Use a function when the values must be read later than the module loads. There is no default password on purpose: incomplete credentials make requests fail with a clear message. |
| `usersAdmin` | | `{}` | `{ openToAuthenticated: true }` lets any signed-in person manage users (legacy parity); by default `chakana.users.manage` is required. |
| *(no `messages`)* | | Spanish and English | What chakana says comes in both languages and follows the language of each request. Override any text in `createPacha({ messages })` by its full key (`'chakana.errors.forbidden'`); see [internationalization](https://github.com/EzequielPuerta/pacha/blob/main/docs/i18n.md). |
| `hasher` | | `'scrypt'` | How passwords are hashed: an algorithm by name (`'scrypt'`, `'pbkdf2'`, `'argon2id'`), a name with its cost (`{ algorithm: 'argon2id', memoryKiB: 65536 }`), or your own `{ hash, verify }` to keep a format you already have. See [Passwords](#passwords). |

Your editor autocompletes these options and shows each one's documentation. A mistake gets a message that says how to fix it, even without TypeScript: a missing required option names what to pass, and a misspelled one suggests the right name (`unknown option "role". Did you mean "roles"?`). Nested options are checked too, with the full path (`unknown option "cookie.sameSte". Did you mean "cookie.sameSite"?`).

## Roles

A role is a name for a set of permissions. There are two kinds, listed together:

- **Built-in roles** come from code: `createChakana({ roles })` and the roles plugins ship (`definePlugin({ roles })`). They are not stored. Change them by deploying.
- **Custom roles** are data. A person with `chakana.roles.manage` (or a superuser) creates them in the roles screen, choosing any permission that exists: the base ones, a plugin's, or one the host declared with `createPacha({ permissions })`. Editing a role applies at once to everyone who has it, and a role cannot be deleted while somebody (or a membership in a tenant) still has it.

```ts
// src/routes/admin/roles/+page.server.ts
export const { load, actions } = chakana.routes.roles;

// src/routes/admin/roles/+page.svelte
<RolesAdmin {data} {form} />   // import { RolesAdmin } from '@pacha-cms/chakana/client'
```

The menu entry "Roles" appears for anyone holding `chakana.roles.manage`. From code, `chakana.roles` offers the same operations (`create`, `update`, `remove`, `list`) and refuses what the screen refuses: a permission nobody declared (with a suggestion), a key that already exists, a built-in role.

## Passwords

Pick the algorithm by name, with the cost you want:

```ts
createChakana({ secret, hasher: 'scrypt' });                                         // the default
createChakana({ secret, hasher: { algorithm: 'pbkdf2', iterations: 1_000_000 } });
createChakana({ secret, hasher: { algorithm: 'argon2id', memoryKiB: 65536, passes: 3 } });   // Node 24.7 or newer
```

| Algorithm | Defaults (OWASP's current advice) | Notes |
|---|---|---|
| `scrypt` | `ln: 15` (N = 32768), `r: 8`, `p: 1` | Works on every Node. |
| `pbkdf2` | HMAC-SHA-256, `iterations: 600000` | Works on every Node. Use it where an algorithm of NIST's list is required. |
| `argon2id` | `memoryKiB: 19456`, `passes: 2`, `parallelism: 1` | Needs Node 24.7 or newer (`crypto.argon2`). On an older Node, chakana refuses to start and says so. |

- **Standard strings.** Hashes are written as `$algorithm$parameters$salt$hash`, which other languages verify. A backend in Python can check a password chakana stored with `argon2-cffi` (`argon2id`) or `passlib` (`scrypt`, `pbkdf2-sha256`), and the other way round: that is how a user table can be shared between a SvelteKit app and a FastAPI one.
- **Changing it locks nobody out.** Whatever the algorithm, chakana verifies the hashes of all of them, and the format it used before hashes described themselves. With the next successful sign-in a hash made with another algorithm or a lower cost is replaced by one of the current choice, without asking anything. If something else still reads the stored hashes and only understands the old format, set `upgrade: false`: chakana keeps verifying them and writes the new format only for new passwords.
- **Your own.** `hasher: { hash(password), verify(password, stored), needsRehash?(stored) }` keeps a format you already have; chakana then does not look inside the hashes.

## Systems

Chakana provides these systems, each behind a token you can ask pacha for (`pacha.system(UserSystem)`) or read from what `createChakana` returns, once `createPacha` has composed it:

| Token | Property | What it is |
|---|---|---|
| `UserSystem` (`chakana.users`) | `chakana.users` | Find, list, create and update users. Emails are unique: a duplicate throws `DuplicateEmailError`. |
| `AuthorizerSystem` (`pacha.authorizer`) | | Pacha's contract for "may this person do this?", answered from the roles, the superuser flag and the state of the account. Plugins that protect something (yuyay's log) ask it, and never learn what a role is. |
| `RoleSystem` (`chakana.roles`) | `chakana.roles` | Built-in and custom roles: list, create, update and delete the custom ones, and what a set of roles grants. A role someone still has cannot be deleted. |
| `SessionSystem` (`chakana.sessions`) | `chakana.sessions` | Start, end and read a login; `revokeAll(userId)` and `purgeExpired()` with revocable sessions. |
| `AccountSystem` (`chakana.accounts`) | `chakana.accounts` | Registration, credentials, password change and recovery, the first superuser. |
| `AccessSystem` (`chakana.access`) | `chakana.access` | What a person may do, read from the database on every call. |
| `TenantSystem` (`chakana.tenants`) | `chakana.tenants` | Organisations and memberships. Only with `tenants: { enabled: true }`. |

Besides its systems, `chakana.routes` holds the ready-made `load` and `actions` of its screens (they store nothing, so they are not a system: they are built from the systems, once). The tokens come from `@pacha-cms/chakana`. The data behind `UserSystem`, `RoleSystem` (the custom roles), `SessionSystem` and `TenantSystem` is written once over `Collection`, in collections named `chakana_users`, `chakana_roles`, `chakana_sessions`, `chakana_tenants` and `chakana_memberships`.

## Replacing a system

Chakana does not recommend it, but you can give `createPacha({ systems: [provide(UserSystem, () => mine)] })` your own implementation, for example one that talks to another service. It is then your responsibility that it behaves as chakana expects, and `@pacha-cms/chakana/testing` has the suite to prove it:

```ts
import { userSystemConformance, tenantSystemConformance } from '@pacha-cms/chakana/testing';
userSystemConformance('mine', async () => ({ system: new MyUserSystem(), cleanup: () => {} }));
```

## Existing users

If your users already live somewhere else, copy them once into `chakana_users`. [The migration guide](docs/migrating-users.md) describes the exact shape and shows a script to adapt; chakana does not ship one, because every project's old data is different.

## Design notes

- `@pacha-cms/chakana` is the server entry; the browser imports from `@pacha-cms/chakana/client` (components and `can`). Types come from `@pacha-cms/chakana` with `import type`.
- The user administration never sends the password hash to the browser.
- An inactive user cannot sign in and has no permissions, even while holding a valid cookie.
- `usersAdmin.openToAuthenticated: true` exists for apps that already let any admin manage users; by default the `chakana.users.manage` permission is required.
- The screen labels come in Spanish and English and follow the page's language. To change one, pass your own `meta` (start from `userMetadata(roles, t)`, with `t = useMessages(chakanaMessages)`), or override the text itself in `createPacha({ messages })`.

## Languages

chakana speaks Spanish and English, in the language of each request, and an app can change any text or add a language. Every text it has, by key and in each language, is listed in [docs/messages.md](docs/messages.md); see [internationalization](https://github.com/EzequielPuerta/pacha/blob/main/docs/i18n.md).

## License

MIT © Ezequiel Puerta
