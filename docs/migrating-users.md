# Migrating existing users

Chakana keeps users in its own collection, `chakana_users`, with a fixed shape. If your users already live somewhere else, copy them once. Chakana does not ship a migration, because every project's old data is different: write a short script in your project, run it once and throw it away.

## The shape chakana expects

| Field | Type | Notes |
|---|---|---|
| `id` | UUID (text) | The user's id, which must be a UUID (`8-4-4-4-12` hex digits): chakana checks it on every write, so an account whose id is not one cannot be updated. If yours already are, keep them, so everything that points at the account keeps working. If they are something else (a Mongo `ObjectId`, a number), give each account a new UUID and update whatever referred to the old id. In Mongo it is the document's `_id`. |
| `email` | text | Lowercase and trimmed. Unique: chakana creates the index. |
| `firstName` | text | |
| `lastName` | text | Empty string if you have none. |
| `passwordHash` | text | Kept as it is. Chakana's default hasher is `scrypt` (`salt:hash`); if yours differs, pass your own `hasher` to `createChakana` and nobody has to reset a password. |
| `photo` | text or `null` | Optional. |
| `isActive` | boolean | |
| `isSuperuser` | boolean | |
| `roles` | list of text | Keys of the roles in your `createChakana({ roles })`. A role you used to keep as a boolean column (`canOperate`) becomes an entry here. |
| `extra` | JSON object | Optional: whatever your app attaches to a person. |
| `createdAt`, `updatedAt` | date | A real date. In Mongo, a BSON date, which is what Mongoose timestamps already give you. |

No other field is allowed: chakana refuses a write with a field it does not know (for example a leftover `canOperate`), so copy into the new collection instead of editing the old one in place.

## Keeping the old collection name

If you would rather call the collection `users` than `chakana_users`, say so with `names` (`createChakana({ names: { chakana_users: 'users' } })`). That only changes the name: the documents in it must still have the shape above, so you cannot simply point chakana at a collection of another shape. Migrate the documents first (into a new collection, or in place if nothing else reads the old ones).

## A script, in Mongo

```ts
import mongoose from 'mongoose';

await mongoose.connect(process.env.MONGODB_URI!);
const old = mongoose.connection.collection('users');
const target = mongoose.connection.collection('chakana_users');

const date = (value: unknown) => (value instanceof Date ? value : new Date());

for (const user of await old.find({}).toArray()) {
	const { _id, ...record } = {
		_id: user._id,
		email: String(user.email).trim().toLowerCase(),
		firstName: user.firstName ?? '',
		lastName: user.lastName ?? '',
		passwordHash: user.passwordHash,
		photo: user.photo ?? null,
		isActive: user.isActive ?? true,
		isSuperuser: user.isSuperuser ?? false,
		roles: [...(user.roles ?? []), ...(user.canOperate ? ['operator'] : [])],
		createdAt: date(user.createdAt),
		updatedAt: date(user.updatedAt ?? user.createdAt)
	};
	// Only what is not there yet, so running it twice changes nothing.
	await target.updateOne({ _id }, { $setOnInsert: record }, { upsert: true });
}
await mongoose.disconnect();
```

Chakana builds the unique index on `email` the first time it writes. Leave the old collection in place until nothing reads it, and remember that stored sessions are not copied: people sign in again.

## If other services read the old collection

They keep reading the old one, which no longer follows what happens in the admin panel. Decide that on purpose: move those services to read `chakana_users`, or keep the two in sync until they do.
