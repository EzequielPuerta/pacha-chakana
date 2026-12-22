/** A person with an account. Storage-agnostic: `id` is whatever string the adapter uses as key. */
export interface User {
	id: string;
	/** Always stored lowercase and trimmed. Unique. */
	email: string;
	firstName: string;
	lastName: string;
	passwordHash: string;
	photo?: string | null;
	isActive: boolean;
	/** Superusers pass every permission check. */
	isSuperuser: boolean;
	/** Keys of the roles configured in chakana (see `ChakanaConfig.roles`). */
	roles: string[];
	/** Free-form profile data for the host app (handle, bio, ...). Not interpreted by chakana. */
	extra?: Record<string, unknown>;
	createdAt: Date;
	updatedAt: Date;
}

/** `lastName` may be left out (it becomes an empty string): not every site asks for one. */
export type NewUser = Pick<User, 'email' | 'firstName' | 'passwordHash'> &
	Partial<Pick<User, 'lastName' | 'photo' | 'isActive' | 'isSuperuser' | 'roles' | 'extra'>>;

export type UserPatch = Partial<
	Pick<
		User,
		| 'email'
		| 'firstName'
		| 'lastName'
		| 'passwordHash'
		| 'photo'
		| 'isActive'
		| 'isSuperuser'
		| 'roles'
		| 'extra'
	>
>;

/** What the session cookie knows about the logged-in person. Cheap to read, never authoritative for permissions. */
export interface SessionUser {
	id?: string;
	email: string;
	firstName: string;
	lastName: string;
	photo?: string;
}

/** A server-side session (only used by the `stored` session strategy). */
export interface StoredSession {
	/** SHA-256 of the cookie token; the token itself is never stored. */
	id: string;
	userId: string;
	expiresAt: Date;
}

/** An organisation or company that groups users. Optional: only used when tenants are enabled. */
export interface Tenant {
	id: string;
	/** Lowercase, URL-safe, unique. */
	slug: string;
	name: string;
	createdAt: Date;
}

/** A user's roles *within* one tenant (added to their global roles). */
export interface Membership {
	tenantId: string;
	userId: string;
	roles: string[];
}

export interface RoleDefinition {
	label: string;
	/** Permission keys, or `'*'` for all of them. */
	permissions: string[];
}

/** The resolved answer to "what may this person do?". */
export interface Access {
	isSuperuser: boolean;
	roles: string[];
	permissions: string[];
	/** `false` when the account is missing or inactive: such a person can do nothing. */
	active: boolean;
	can(permission: string): boolean;
}

/** What `routes.layoutUser` puts in page data. */
export interface LayoutUser {
	email: string;
	firstName: string;
	lastName: string;
	photo?: string;
	isSuperuser: boolean;
	roles: string[];
	permissions: string[];
}
