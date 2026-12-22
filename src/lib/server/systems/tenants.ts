import { defineSystem } from '@pacha-cms/core';
import {
	datetime,
	defineSchema,
	json,
	text,
	UniqueViolationError,
	uuid
} from '@pacha-cms/core/collections';
import type { Collection, CollectionFactory, Infer } from '@pacha-cms/core/collections';
import { DuplicateSlugError } from '../../errors.js';
import type { Membership, Tenant } from '../../types.js';

/** Tenants (organisations) and who belongs to them. Only provided when `tenants: { enabled: true }`. */
export interface TenantSystem {
	/** @throws DuplicateSlugError */
	createTenant(input: { slug: string; name: string }): Promise<Tenant>;
	findTenantById(id: string): Promise<Tenant | null>;
	findTenantBySlug(slug: string): Promise<Tenant | null>;
	listTenants(): Promise<Tenant[]>;
	/** Creates or replaces the user's roles in that tenant. */
	setMembership(membership: Membership): Promise<void>;
	removeMembership(tenantId: string, userId: string): Promise<void>;
	membershipsOfUser(userId: string): Promise<Membership[]>;
	membersOfTenant(tenantId: string): Promise<Membership[]>;
}

/** The token for the tenants: `pacha.system(TenantSystem)`, or `chakana.tenants`. */
export const TenantSystem = defineSystem<TenantSystem>('chakana.tenants');

/** Tenants and memberships over any pacha `CollectionFactory` (collections `chakana_tenants` and `chakana_memberships`). */
export const tenantSchema = defineSchema({
	id: uuid(),
	slug: text(),
	name: text(),
	createdAt: datetime()
});
export const membershipSchema = defineSchema({
	id: text(),
	tenantId: uuid(),
	userId: uuid(),
	roles: json<string[]>()
});
type TenantRecord = Infer<typeof tenantSchema>;
type MembershipRecord = Infer<typeof membershipSchema>;

const toTenant = (record: TenantRecord): Tenant => ({
	id: record.id,
	slug: record.slug,
	name: record.name,
	createdAt: record.createdAt
});
const toMembership = ({ tenantId, userId, roles }: MembershipRecord): Membership => ({
	tenantId,
	userId,
	roles: [...roles]
});

/** The one implementation of `TenantSystem`. */
export class TenantSystemImplementation implements TenantSystem {
	readonly #tenants: Collection<TenantRecord>;
	readonly #memberships: Collection<MembershipRecord>;

	constructor(collections: CollectionFactory) {
		this.#tenants = collections('chakana_tenants', {
			schema: tenantSchema,
			indexes: [{ fields: ['slug'], unique: true }]
		});
		this.#memberships = collections('chakana_memberships', {
			schema: membershipSchema,
			indexes: [{ fields: ['userId'] }, { fields: ['tenantId'] }]
		});
	}

	async createTenant(input: { slug: string; name: string }) {
		let record: TenantRecord;
		try {
			record = await this.#tenants.create({
				slug: input.slug,
				name: input.name,
				createdAt: new Date()
			});
		} catch (error) {
			if (error instanceof UniqueViolationError) throw new DuplicateSlugError(input.slug);
			throw error;
		}
		return toTenant(record);
	}
	async findTenantById(id: string) {
		const record = await this.#tenants.get(id);
		return record ? toTenant(record) : null;
	}
	async findTenantBySlug(slug: string) {
		const [record] = await this.#tenants.find({ where: { slug }, limit: 1 });
		return record ? toTenant(record) : null;
	}
	async listTenants() {
		return (await this.#tenants.find()).map(toTenant).sort((a, b) => a.name.localeCompare(b.name));
	}
	async setMembership(membership: Membership) {
		await this.#memberships.put({
			...membership,
			roles: [...membership.roles],
			id: `${membership.tenantId}:${membership.userId}`
		});
	}
	async removeMembership(tenantId: string, userId: string) {
		await this.#memberships.remove(`${tenantId}:${userId}`);
	}
	async membershipsOfUser(userId: string) {
		return (await this.#memberships.find({ where: { userId } })).map(toMembership);
	}
	async membersOfTenant(tenantId: string) {
		return (await this.#memberships.find({ where: { tenantId } })).map(toMembership);
	}
}
