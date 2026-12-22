/**
 * Users: what chakana needs to know about the people who sign in, written once over pacha's generic `Collection`, so it runs
 * on memory, SQLite, Mongo or any adapter. Emails are unique (a unique index of the database, so two simultaneous sign-ups
 * cannot both win) and arrive already normalised (lowercase, trimmed) by chakana.
 *
 * Collection name: `chakana_users`. To keep users somewhere else, give `createPacha` your own system for this token.
 */
import { defineSystem } from '@pacha-cms/core';
import {
	boolean,
	datetime,
	defineSchema,
	json,
	text,
	UniqueViolationError,
	uuid
} from '@pacha-cms/core/collections';
import type { Collection, CollectionFactory, Infer } from '@pacha-cms/core/collections';
import { DuplicateEmailError } from '../../errors.js';
import type { NewUser, User, UserPatch } from '../../types.js';

/** The people who can sign in. `roles` is a set: an implementation need not keep the order it was given. */
export interface UserSystem {
	findById(id: string): Promise<User | null>;
	findByEmail(email: string): Promise<User | null>;
	/** All users, ordered by first name. */
	list(): Promise<User[]>;
	/** @throws DuplicateEmailError */
	create(input: NewUser): Promise<User>;
	/** Returns `null` when the user does not exist. @throws DuplicateEmailError */
	update(id: string, patch: UserPatch): Promise<User | null>;
}

/** The token for the users: `pacha.system(UserSystem)`, or `chakana.users`. */
export const UserSystem = defineSystem<UserSystem>('chakana.users');

export const userSchema = defineSchema({
	id: uuid(),
	email: text(),
	firstName: text(),
	lastName: text(),
	passwordHash: text({ sensitive: true }),
	photo: text({ nullable: true, optional: true }),
	isActive: boolean(),
	isSuperuser: boolean(),
	roles: json<string[]>(),
	extra: json<Record<string, unknown>>({ optional: true }),
	createdAt: datetime(),
	updatedAt: datetime()
});
type UserRecord = Infer<typeof userSchema>;

const toUser = (record: UserRecord): User => ({
	id: record.id,
	email: record.email,
	firstName: record.firstName,
	lastName: record.lastName,
	passwordHash: record.passwordHash,
	photo: record.photo,
	isActive: record.isActive,
	isSuperuser: record.isSuperuser,
	roles: [...record.roles],
	extra: record.extra,
	createdAt: record.createdAt,
	updatedAt: record.updatedAt
});

/** The one implementation of `UserSystem`, over a `CollectionFactory`. */
export class UserSystemImplementation implements UserSystem {
	readonly #users: Collection<UserRecord>;

	constructor(collections: CollectionFactory) {
		this.#users = collections('chakana_users', {
			schema: userSchema,
			indexes: [{ fields: ['email'], unique: true }]
		});
	}

	async findById(id: string) {
		const record = await this.#users.get(id);
		return record ? toUser(record) : null;
	}

	async findByEmail(email: string) {
		const [record] = await this.#users.find({ where: { email }, limit: 1 });
		return record ? toUser(record) : null;
	}

	async list() {
		return (await this.#users.find())
			.map(toUser)
			.sort((a, b) => a.firstName.localeCompare(b.firstName));
	}

	async create(input: NewUser) {
		const now = new Date();
		const data: Omit<UserRecord, 'id'> = {
			email: input.email,
			firstName: input.firstName,
			lastName: input.lastName ?? '',
			passwordHash: input.passwordHash,
			photo: input.photo ?? null,
			isActive: input.isActive ?? true,
			isSuperuser: input.isSuperuser ?? false,
			roles: [...(input.roles ?? [])],
			extra: input.extra,
			createdAt: now,
			updatedAt: now
		};
		let record!: UserRecord;
		await this.#write(async () => void (record = await this.#users.create(data)), input.email);
		return toUser(record);
	}

	async update(id: string, patch: UserPatch) {
		const current = await this.#users.get(id);
		if (!current) return null;
		// Strictly increasing, so "most recently changed" is reliable even within one millisecond.
		const updatedAt = new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1));
		// A key set to `undefined` means "leave as is", like an omitted one.
		const changes = Object.fromEntries(
			Object.entries(patch).filter(([, value]) => value !== undefined)
		);
		const next: UserRecord = { ...current, ...changes, updatedAt };
		await this.#write(() => this.#users.put(next), next.email);
		return toUser(next);
	}

	async #write(write: () => Promise<void>, email: string) {
		try {
			await write();
		} catch (error) {
			if (error instanceof UniqueViolationError) throw new DuplicateEmailError(email);
			throw error;
		}
	}
}
