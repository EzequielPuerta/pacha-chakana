/**
 * Roles: bundles of permissions you give to people. Written once over pacha's generic `Collection`.
 *
 * Two kinds, both listed together:
 * - **built-in** roles come from code: `createChakana({ roles })` and the roles plugins ship (`definePlugin({ roles })`). They are not
 *   stored, so a deploy changes them and nobody can edit or delete them from the screen.
 * - **custom** roles are data, created by an administrator in the roles screen (collection `chakana_roles`). They can combine any of the
 *   permissions that exist, whether the base ones, a plugin's or the host's, but a permission itself is never created from here.
 */
import { defineSystem, suggest } from '@pacha-cms/core';
import type { Resolved, RoleDef } from '@pacha-cms/core';
import { datetime, defineSchema, json, text } from '@pacha-cms/core/collections';
import type { Collection, CollectionFactory, Infer } from '@pacha-cms/core/collections';
import {
	BuiltInRoleError,
	DuplicateRoleError,
	InvalidRoleError,
	RoleInUseError,
	UnknownPermissionError
} from '../../errors.js';
import type { TenantSystem } from './tenants.js';
import type { UserSystem } from './users.js';

export const roleSchema = defineSchema({
	id: text(),
	label: text(),
	permissions: json<string[]>(),
	createdAt: datetime(),
	updatedAt: datetime()
});
type RoleRecord = Infer<typeof roleSchema>;

/** A role as the rest of the app sees it. */
export interface Role {
	key: string;
	label: string;
	/** Permission keys. A built-in role may hold `'*'`, which stands for all of them. */
	permissions: string[];
	/** `true` for roles that come from code: they cannot be changed here. */
	builtIn: boolean;
}

export interface RoleSystem {
	/** Built-in roles first, in the order they were declared, then custom ones by label. */
	list(): Promise<Role[]>;
	get(key: string): Promise<Role | null>;
	/** @throws DuplicateRoleError, InvalidRoleError, UnknownPermissionError */
	create(input: { key: string; label: string; permissions: string[] }): Promise<Role>;
	/** `null` when the role does not exist. @throws BuiltInRoleError, InvalidRoleError, UnknownPermissionError */
	update(key: string, patch: { label?: string; permissions?: string[] }): Promise<Role | null>;
	/** `false` when there was nothing to remove. @throws BuiltInRoleError, RoleInUseError */
	remove(key: string): Promise<boolean>;
	/** What the roles grant together: the union of their permissions (`'*'` means all of them). A key that is not a role grants nothing. */
	permissionsOf(keys: readonly string[]): Promise<string[]>;
}

/** The token for the roles: `pacha.system(RoleSystem)`, or `chakana.roles`. */
export const RoleSystem = defineSystem<RoleSystem>('chakana.roles');

const ROLE_KEY = /^[a-z][a-z0-9_-]*$/;

export interface RoleSystemDeps {
	/** The roles that come from code. */
	builtIn: Resolved<RoleDef>[];
	/** The permission keys that exist. A custom role may grant only these. */
	knownPermissions: () => string[];
	users: UserSystem;
	tenants?: TenantSystem;
}

const toRole = (record: RoleRecord): Role => ({
	key: record.id,
	label: record.label,
	permissions: [...record.permissions],
	builtIn: false
});

/** The one implementation of `RoleSystem`, over a `CollectionFactory`. */
export class RoleSystemImplementation implements RoleSystem {
	readonly #roles: Collection<RoleRecord>;
	readonly #deps: RoleSystemDeps;
	readonly #builtIn: Map<string, Role>;

	constructor(collections: CollectionFactory, deps: RoleSystemDeps) {
		this.#deps = deps;
		this.#roles = collections('chakana_roles', { schema: roleSchema });
		this.#builtIn = new Map(
			deps.builtIn.map((role) => [
				role.key,
				{ key: role.key, label: role.label, permissions: [...role.permissions], builtIn: true }
			])
		);
	}

	async list() {
		const custom = (await this.#roles.find())
			.map(toRole)
			.sort((a, b) => a.label.localeCompare(b.label));
		return [...this.#builtIn.values(), ...custom];
	}

	async get(key: string) {
		const builtIn = this.#builtIn.get(key);
		if (builtIn) return builtIn;
		const record = await this.#roles.get(key);
		return record ? toRole(record) : null;
	}

	async create(input: { key: string; label: string; permissions: string[] }) {
		const key = input.key.trim();
		if (!ROLE_KEY.test(key))
			throw new InvalidRoleError(
				`Invalid role key "${key}": use lowercase letters, digits, dashes and underscores, starting with a letter`
			);
		const label = this.#label(input.label);
		const permissions = this.#permissions(input.permissions);
		if (this.#builtIn.has(key)) throw new DuplicateRoleError(key);
		const now = new Date();
		try {
			await this.#roles.insert({ id: key, label, permissions, createdAt: now, updatedAt: now });
		} catch (error) {
			// `insert` refuses an id that exists, and says so with the collection's own error.
			if ((error as Error).name === 'UniqueViolationError') throw new DuplicateRoleError(key);
			throw error;
		}
		return { key, label, permissions, builtIn: false };
	}

	async update(key: string, patch: { label?: string; permissions?: string[] }) {
		if (this.#builtIn.has(key)) throw new BuiltInRoleError(key);
		const current = await this.#roles.get(key);
		if (!current) return null;
		const next: RoleRecord = {
			...current,
			label: patch.label === undefined ? current.label : this.#label(patch.label),
			permissions:
				patch.permissions === undefined
					? current.permissions
					: this.#permissions(patch.permissions),
			updatedAt: new Date()
		};
		await this.#roles.put(next);
		return toRole(next);
	}

	async remove(key: string) {
		if (this.#builtIn.has(key)) throw new BuiltInRoleError(key);
		if (!(await this.#roles.get(key))) return false;
		const holders = await this.#holders(key);
		if (holders) throw new RoleInUseError(key, holders);
		return this.#roles.remove(key);
	}

	async permissionsOf(keys: readonly string[]) {
		const granted = new Set<string>();
		const custom: string[] = [];
		for (const key of keys) {
			const builtIn = this.#builtIn.get(key);
			if (builtIn) for (const permission of builtIn.permissions) granted.add(permission);
			else custom.push(key);
		}
		if (custom.length)
			for (const record of await this.#roles.find({ where: { id: { in: custom } } }))
				for (const permission of record.permissions) granted.add(permission);
		return [...granted];
	}

	#label(label: string) {
		const trimmed = label.trim();
		if (!trimmed) throw new InvalidRoleError('A role needs a name');
		return trimmed;
	}

	#permissions(requested: string[]) {
		const known = this.#deps.knownPermissions();
		const unique = [...new Set(requested)];
		for (const permission of unique) {
			if (!known.includes(permission))
				throw new UnknownPermissionError(permission, suggest(permission, known));
		}
		return unique;
	}

	/** How many people hold the role, globally or inside a tenant. A collection cannot search inside a list, so this reads them: roles change rarely. */
	async #holders(key: string) {
		let holders = (await this.#deps.users.list()).filter((user) => user.roles.includes(key)).length;
		if (this.#deps.tenants) {
			for (const tenant of await this.#deps.tenants.listTenants()) {
				holders += (await this.#deps.tenants.membersOfTenant(tenant.id)).filter((membership) =>
					membership.roles.includes(key)
				).length;
			}
		}
		return holders;
	}
}
