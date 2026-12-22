import { describe, expect, it } from 'vitest';
import { createPacha } from '@pacha-cms/core';
import { memoryCollections } from '@pacha-cms/core/collections/memory';
import { createChakana, createHasher } from '../src/lib/server/index.js';
import type { PasswordHasher } from '../src/lib/server/index.js';

// Cheap on purpose: these tests are about formats and behaviour, not about how slow an attacker is made to be.
const fast = {
	scrypt: { algorithm: 'scrypt', ln: 10 },
	pbkdf2: { algorithm: 'pbkdf2', iterations: 1000 }
} as const;
const hasArgon2 =
	((await import('node:crypto')) as unknown as { argon2?: unknown }).argon2 !== undefined;

/** Hashes of 'correct horse battery' made by Python (passlib and argon2-cffi), to prove the formats are the standard ones. */
const FROM_PYTHON = {
	scrypt:
		'$scrypt$ln=15,r=8,p=1$DeEc43xvrfV+z1kLobT23g$Sh7r/IMG+rIDwHNzRrSnMRLM984pCRFN+H0h5mcNSho',
	pbkdf2:
		'$pbkdf2-sha256$600000$M4YwJoQQQogR4rz3PoeQkg$YJ1IY7kIk7odxgNZcrWhI8t7nzQaSgr7dQ5FO0z2B6Q',
	argon2id:
		'$argon2id$v=19$m=19456,t=2,p=1$q1J4ET9wQo//RqVH5TkGVg$EPr9LSaW8zSVgfi/p/HjitsBpHqjkhruViV/s0707Xg'
};
const PASSWORD = 'correct horse battery';

describe('hashes by algorithm name', () => {
	it('write the standard $algorithm$parameters$salt$hash form, with a fresh salt every time', async () => {
		const scrypt = createHasher('scrypt');
		const first = await scrypt.hash('some-password');
		expect(first).toMatch(/^\$scrypt\$ln=15,r=8,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
		expect(await scrypt.hash('some-password')).not.toBe(first);
		expect(await createHasher(fast.pbkdf2).hash('x')).toMatch(
			/^\$pbkdf2-sha256\$1000\$[A-Za-z0-9./]{22}\$[A-Za-z0-9./]{43}$/
		);
	});

	it('check the right password and refuse a wrong one, an empty one and garbage', async () => {
		for (const spec of [fast.scrypt, fast.pbkdf2]) {
			const hasher = createHasher(spec);
			const hash = await hasher.hash('correct-password');
			expect(await hasher.verify('correct-password', hash)).toBe(true);
			expect(await hasher.verify('wrong-password', hash)).toBe(false);
			expect(await hasher.verify('', hash)).toBe(false);
			expect(await hasher.verify('correct-password', 'not a hash')).toBe(false);
			expect(await hasher.verify('correct-password', '$unknown$x$y$z')).toBe(false);
		}
	});

	it('verify hashes made by Python libraries, which is what lets a backend and chakana share passwords', async () => {
		const hasher = createHasher('scrypt');
		expect(await hasher.verify(PASSWORD, FROM_PYTHON.scrypt)).toBe(true);
		expect(await hasher.verify('nope', FROM_PYTHON.scrypt)).toBe(false);
		expect(await hasher.verify(PASSWORD, FROM_PYTHON.pbkdf2)).toBe(true);
		expect(await hasher.verify('nope', FROM_PYTHON.pbkdf2)).toBe(false);
	});

	it.skipIf(!hasArgon2)(
		"argon2id, where Node has it: writes the standard form, and verifies argon2-cffi's",
		async () => {
			const hasher = createHasher({ algorithm: 'argon2id', memoryKiB: 1024, passes: 1 });
			const hash = await hasher.hash('pw');
			expect(hash).toMatch(/^\$argon2id\$v=19\$m=1024,t=1,p=1\$/);
			expect(await hasher.verify('pw', hash)).toBe(true);
			expect(await createHasher('argon2id').verify(PASSWORD, FROM_PYTHON.argon2id)).toBe(true);
		}
	);

	it.skipIf(hasArgon2)(
		'argon2id, where Node lacks it: says so at startup, and refuses to guess when asked to verify one',
		async () => {
			expect(() => createHasher('argon2id')).toThrow(
				/argon2id needs Node 24\.7 or newer.*Use 'scrypt' or 'pbkdf2'/
			);
			await expect(createHasher('scrypt').verify(PASSWORD, FROM_PYTHON.argon2id)).rejects.toThrow(
				/argon2id needs Node 24\.7/
			);
		}
	);

	it('refuse a name that does not exist, suggesting the right one, and costs that make no sense', () => {
		expect(() => createHasher('scryp' as never)).toThrow(
			'unknown hash algorithm "scryp". Did you mean "scrypt"? Available: scrypt, pbkdf2, argon2id.'
		);
		expect(() => createHasher({ algorithm: 'scrypt', ln: 3 })).toThrow(/scrypt: ln must be/);
		expect(() => createHasher({ algorithm: 'pbkdf2', iterations: 5 })).toThrow(
			/pbkdf2: iterations/
		);
	});

	it('accept an implementation of your own, as it is', async () => {
		const mine: PasswordHasher = {
			hash: async (p) => `mine:${p}`,
			verify: async (p, s) => s === `mine:${p}`
		};
		expect(createHasher(mine)).toBe(mine);
	});
});

describe('changing the algorithm never locks anybody out', () => {
	it('verifies the format chakana used before hashes described themselves, and wants it replaced', async () => {
		const hasher = createHasher(fast.scrypt);
		const crypto = await import('node:crypto');
		const salt = 'ab12cd34ef56ab12cd34ef56ab12cd34';
		const key = crypto.scryptSync('old-password', salt, 64).toString('hex');
		expect(await hasher.verify('old-password', `${salt}:${key}`)).toBe(true);
		expect(await hasher.verify('other', `${salt}:${key}`)).toBe(false);
		expect(hasher.needsRehash!(`${salt}:${key}`)).toBe(true);
	});

	it('knows when a hash is not what is configured now: another algorithm, or another cost', async () => {
		const cheap = createHasher(fast.scrypt);
		const hash = await cheap.hash('pw');
		expect(cheap.needsRehash!(hash)).toBe(false);
		expect(createHasher({ algorithm: 'scrypt', ln: 11 }).needsRehash!(hash)).toBe(true);
		expect(createHasher(fast.pbkdf2).needsRehash!(hash)).toBe(true);
		expect(createHasher(fast.pbkdf2).needsRehash!(await createHasher(fast.pbkdf2).hash('pw'))).toBe(
			false
		);
		expect(cheap.needsRehash!('garbage')).toBe(true);
	});

	it('can be told not to upgrade, for when something else still reads the old format', async () => {
		const hasher = createHasher({ ...fast.pbkdf2, upgrade: false });
		const old = await createHasher(fast.scrypt).hash('pw');
		expect(hasher.needsRehash!(old)).toBe(false);
		expect(await hasher.verify('pw', old)).toBe(true);
		expect(await hasher.hash('pw')).toMatch(/^\$pbkdf2/);
	});

	it('upgrades a stored hash at the next sign-in, with the same password, and not before', async () => {
		const chakana = createChakana({ secret: 's', hasher: fast.pbkdf2 });
		createPacha({ plugins: [chakana], collections: memoryCollections() });
		const old = await createHasher(fast.scrypt).hash('secret123');
		const user = await chakana.accounts.createUser({
			email: 'ana@example.com',
			firstName: 'Ana',
			passwordHash: old
		});
		expect(old).toMatch(/^\$scrypt\$/);

		expect(await chakana.accounts.verifyCredentials('ana@example.com', 'wrong')).toBeNull();
		expect((await chakana.users.findById(user.id))?.passwordHash).toBe(old);

		expect((await chakana.accounts.verifyCredentials('ana@example.com', 'secret123'))?.email).toBe(
			'ana@example.com'
		);
		const upgraded = (await chakana.users.findById(user.id))!.passwordHash;
		expect(upgraded).toMatch(/^\$pbkdf2-sha256\$1000\$/);
		expect(await chakana.accounts.verifyCredentials('ana@example.com', 'secret123')).not.toBeNull();
		expect((await chakana.users.findById(user.id))!.passwordHash).toBe(upgraded);
	});

	it('never leaves someone out because the upgrade failed: they are signed in, and it is retried next time', async () => {
		const chakana = createChakana({ secret: 's', hasher: fast.pbkdf2 });
		createPacha({ plugins: [chakana], collections: memoryCollections() });
		const user = await chakana.accounts.createUser({
			email: 'ana@example.com',
			firstName: 'Ana',
			passwordHash: await createHasher(fast.scrypt).hash('pw123456')
		});
		const real = chakana.users.update.bind(chakana.users);
		(chakana.users as { update: unknown }).update = async () => {
			throw new Error('database hiccup');
		};
		expect(await chakana.accounts.verifyCredentials('ana@example.com', 'pw123456')).not.toBeNull();
		(chakana.users as { update: unknown }).update = real;
		await chakana.accounts.verifyCredentials('ana@example.com', 'pw123456');
		expect((await chakana.users.findById(user.id))!.passwordHash).toMatch(/^\$pbkdf2/);
	});

	it('is chosen with the hasher option, by name, with its cost, or as an implementation', async () => {
		const byName = createChakana({ secret: 's', hasher: 'pbkdf2' });
		createPacha({ plugins: [byName], collections: memoryCollections() });
		expect(await byName.accounts.hashPassword('x')).toMatch(/^\$pbkdf2-sha256\$600000\$/);
		const byCost = createChakana({ secret: 's', hasher: fast.scrypt });
		createPacha({ plugins: [byCost], collections: memoryCollections() });
		expect(await byCost.accounts.hashPassword('x')).toMatch(/^\$scrypt\$ln=10,/);
		expect(() => createChakana({ secret: 's', hasher: 'scryp' as never })).toThrow(
			/Did you mean "scrypt"\?/
		);
	});
});
