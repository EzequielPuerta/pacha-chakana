import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import mongoose from 'mongoose';
import type { CollectionFactory } from '@pacha-cms/core/collections';
import { memoryCollections } from '@pacha-cms/core/collections/memory';
import { mongooseCollections } from '@pacha-cms/adapter-mongoose';
import { sqliteCollections } from '@pacha-cms/adapter-sqlite';

const mongoUri = process.env.PACHA_TEST_MONGO_URI;

/** The databases every scenario runs on: memory, SQLite and, when PACHA_TEST_MONGO_URI is set, Mongo. Each call gives a fresh, empty one. */
export const engines: Record<
	string,
	() => Promise<{ collections: CollectionFactory; cleanup?: () => Promise<void> }>
> = {
	memory: async () => ({ collections: memoryCollections() }),
	sqlite: async () => ({ collections: sqliteCollections(new DatabaseSync(':memory:')) }),
	...(mongoUri && {
		mongoose: async () => {
			const connection = new mongoose.Mongoose();
			await connection.connect(mongoUri, { dbName: `chakana_${randomUUID().replaceAll('-', '')}` });
			return {
				collections: mongooseCollections(connection, {
					modelPrefix: `C${randomUUID().slice(0, 8)}`
				}),
				cleanup: async () => {
					await connection.connection.dropDatabase();
					await connection.disconnect();
				}
			};
		}
	})
};
