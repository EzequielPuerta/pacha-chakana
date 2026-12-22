import { error } from '@sveltejs/kit';
import { defineSystem } from '@pacha-cms/core';
import type { RoleSystem } from './roles.js';
import type { TenantSystem } from './tenants.js';
import type { UserSystem } from './users.js';
import type { Access, SessionUser, User } from '../../types.js';
import type { ChakanaT } from '../../messages/index.js';

const NONE: Access = {
	isSuperuser: false,
	roles: [],
	permissions: [],
	active: false,
	can: () => false
};

export interface AccessDeps {
	users: UserSystem;
	tenants?: TenantSystem;
	roles: RoleSystem;
	t: ChakanaT;
}

/**
 * Answers "what may this person do?" from the database on every call, so revoking a role or
 * deactivating an account applies at once, even to someone holding a valid session cookie.
 */
export interface AccessSystem {
	/** Resolves a user (already loaded, or found from the session) into their permissions. `tenantId` adds their roles there. */
	of(who: SessionUser | User | null | undefined, tenantId?: string): Promise<Access>;
	/** @throws 401 without a session, 403 without the permission. */
	require(
		session: SessionUser | null,
		permission: string,
		options?: { tenantId?: string; message?: string }
	): Promise<Access>;
	/** @throws 401 without a session, 403 unless the person is a superuser. */
	requireSuperuser(session: SessionUser | null): Promise<Access>;
}

/** The token: ask for it with `pacha.system(AccessSystem)`. */
export const AccessSystem = defineSystem<AccessSystem>('chakana.access');

/** The one implementation of `AccessSystem`. */
export class AccessSystemImplementation implements AccessSystem {
	readonly #deps: AccessDeps;

	constructor(deps: AccessDeps) {
		this.#deps = deps;
	}

	/** Resolves a user (already loaded, or found from the session) into their permissions. `tenantId` adds their roles there. */
	async of(who: SessionUser | User | null | undefined, tenantId?: string): Promise<Access> {
		if (!who) return NONE;
		const user = await this.#load(who);
		if (!user?.isActive) return NONE;

		const roles = new Set(user.roles);
		if (tenantId && this.#deps.tenants) {
			const memberships = await this.#deps.tenants.membershipsOfUser(user.id);
			for (const role of memberships.find((m) => m.tenantId === tenantId)?.roles ?? [])
				roles.add(role);
		}
		return this.#build(
			user.isSuperuser,
			[...roles],
			await this.#deps.roles.permissionsOf([...roles])
		);
	}

	/** @throws 401 without a session, 403 without the permission. */
	async require(
		session: SessionUser | null,
		permission: string,
		options: { tenantId?: string; message?: string } = {}
	) {
		const access = await this.#authenticated(session, options.tenantId);
		if (!access.can(permission)) error(403, options.message ?? this.#deps.t('errors.forbidden'));
		return access;
	}

	async requireSuperuser(session: SessionUser | null) {
		const access = await this.#authenticated(session);
		if (!access.isSuperuser) error(403, this.#deps.t('errors.superuserOnly'));
		return access;
	}

	async #authenticated(session: SessionUser | null, tenantId?: string) {
		if (!session) error(401, this.#deps.t('errors.notAuthenticated'));
		return this.of(session, tenantId);
	}

	async #load(who: SessionUser | User): Promise<User | null> {
		if ('passwordHash' in who) return who;
		if (who.id) {
			const byId = await this.#deps.users.findById(who.id);
			if (byId) return byId;
		}
		return this.#deps.users.findByEmail(who.email.trim().toLowerCase());
	}

	#build(isSuperuser: boolean, roles: string[], permissions: string[]): Access {
		const granted = new Set<string>(permissions);
		const all = isSuperuser || granted.has('*');
		return {
			isSuperuser,
			roles,
			permissions: [...granted],
			active: true,
			can: (permission) => all || granted.has(permission)
		};
	}
}
