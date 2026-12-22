import { datetime, defineSchema, text, uuid } from '@pacha-cms/core/collections';
import type { Collection, CollectionFactory, Infer } from '@pacha-cms/core/collections';
import type { StoredSession } from '../../../types.js';

/** The records behind revocable sessions, over any pacha `CollectionFactory` (collection `chakana_sessions`). Internal to the sessions system. */
export const sessionSchema = defineSchema({ id: text(), userId: uuid(), expiresAt: datetime() });
type SessionRecord = Infer<typeof sessionSchema>;

export class SessionRecords {
	readonly #sessions: Collection<SessionRecord>;

	constructor(collections: CollectionFactory) {
		this.#sessions = collections('chakana_sessions', {
			schema: sessionSchema,
			indexes: [{ fields: ['userId'] }, { fields: ['expiresAt'] }]
		});
	}

	async create(session: StoredSession) {
		await this.#sessions.put({
			id: session.id,
			userId: session.userId,
			expiresAt: session.expiresAt
		});
	}
	async find(id: string) {
		const record = await this.#sessions.get(id);
		return record ? { id: record.id, userId: record.userId, expiresAt: record.expiresAt } : null;
	}
	async delete(id: string) {
		await this.#sessions.remove(id);
	}
	async deleteByUser(userId: string) {
		for (const { id } of await this.#sessions.find({ where: { userId } }))
			await this.#sessions.remove(id);
	}
	/** Removes the sessions that expired at or before `now`. */
	async purgeExpired(now: Date = new Date()) {
		for (const { id } of await this.#sessions.find({ where: { expiresAt: { lte: now } } }))
			await this.#sessions.remove(id);
	}
}
