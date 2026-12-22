import crypto from 'node:crypto';
import { suggest } from '@pacha-cms/core';

/**
 * How passwords are hashed and checked. Pass your own to `createChakana({ hasher })` to keep a format you already have: only `hash`
 * and `verify` are required. `needsRehash` is optional: when it says `true` for a stored hash, chakana saves a new one in the next
 * successful sign-in, so people move to a better algorithm or cost without being asked for anything.
 */
export interface PasswordHasher {
	hash(password: string): Promise<string>;
	verify(password: string, stored: string): Promise<boolean>;
	needsRehash?(stored: string): boolean;
}

export type HashAlgorithm = 'scrypt' | 'pbkdf2' | 'argon2id';

/** The cost of each algorithm. Everything has a default that follows OWASP's current recommendation. */
export interface HashSpec {
	algorithm: HashAlgorithm;
	/** scrypt: log2 of the CPU/memory cost N. @default 15 (N = 32768) */
	ln?: number;
	/** scrypt: block size. @default 8 */
	r?: number;
	/** scrypt: parallelism. @default 1 */
	p?: number;
	/** pbkdf2 (HMAC-SHA-256): rounds. @default 600000 */
	iterations?: number;
	/** argon2id: memory in KiB. @default 19456 (19 MiB) */
	memoryKiB?: number;
	/** argon2id: passes over the memory. @default 2 */
	passes?: number;
	/** argon2id: lanes. @default 1 */
	parallelism?: number;
	/**
	 * Replace a hash made with another algorithm or cost at the next sign-in. Turn it off if something else still reads the stored hashes
	 * and only understands the old format: chakana then keeps verifying them, and writes the new format only for new passwords.
	 * @default true
	 */
	upgrade?: boolean;
}

export const HASH_ALGORITHMS: readonly HashAlgorithm[] = ['scrypt', 'pbkdf2', 'argon2id'];

const KEY_LENGTH = 32;
const SALT_LENGTH = 16;

/** Base64 without padding, as the PHC string format (argon2, scrypt) writes it. */
const b64 = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');
const fromB64 = (text: string) => Buffer.from(text, 'base64');
/** "Adapted" base64, the variant passlib uses for pbkdf2: `.` where the standard has `+`. */
const ab64 = (bytes: Buffer) => b64(bytes).replaceAll('+', '.');
const fromAb64 = (text: string) => fromB64(text.replaceAll('.', '+'));

const run = <T>(start: (done: (error: Error | null, result: T) => void) => void) =>
	new Promise<T>((resolve, reject) =>
		start((error, result) => (error ? reject(error) : resolve(result)))
	);

const same = (a: Buffer, b: Buffer) => a.length === b.length && crypto.timingSafeEqual(a, b);

type Argon2 = (
	algorithm: string,
	parameters: Record<string, unknown>,
	callback: (error: Error | null, key: Buffer) => void
) => void;
const nodeArgon2 = (): Argon2 | undefined => (crypto as unknown as { argon2?: Argon2 }).argon2;

function needArgon2(): Argon2 {
	const argon2 = nodeArgon2();
	if (!argon2) {
		throw new Error(
			`argon2id needs Node 24.7 or newer (it is crypto.argon2); this is Node ${process.versions.node}. Use 'scrypt' or 'pbkdf2', or upgrade Node.`
		);
	}
	return argon2;
}

const argon2Key = (
	password: string,
	salt: Buffer,
	memoryKiB: number,
	passes: number,
	parallelism: number
) =>
	run<Buffer>((done) =>
		needArgon2()(
			'argon2id',
			{
				message: Buffer.from(password),
				nonce: salt,
				parallelism,
				tagLength: KEY_LENGTH,
				memory: memoryKiB,
				passes
			},
			(error, key) => done(error, Buffer.from(key))
		)
	);

const scryptKey = (password: string, salt: Buffer, ln: number, r: number, p: number) =>
	run<Buffer>((done) =>
		crypto.scrypt(password, salt, KEY_LENGTH, { N: 2 ** ln, r, p, maxmem: 256 * 2 ** ln * r }, done)
	);

const pbkdf2Key = (password: string, salt: Buffer, iterations: number) =>
	run<Buffer>((done) => crypto.pbkdf2(password, salt, iterations, KEY_LENGTH, 'sha256', done));

/** The algorithm and cost a stored hash was made with, or `null` for a string no known algorithm wrote. */
function parse(stored: string):
	| { kind: 'legacy'; salt: string; key: Buffer }
	| { kind: 'scrypt'; ln: number; r: number; p: number; salt: Buffer; key: Buffer }
	| { kind: 'pbkdf2'; iterations: number; salt: Buffer; key: Buffer }
	| {
			kind: 'argon2id';
			memoryKiB: number;
			passes: number;
			parallelism: number;
			salt: Buffer;
			key: Buffer;
	  }
	| null {
	if (!stored.startsWith('$')) {
		// What chakana wrote before hashes described themselves: `salt:key`, both in hex, the salt used as text.
		const [salt, key] = stored.split(':');
		return salt && key && /^[0-9a-f]+$/i.test(key)
			? { kind: 'legacy', salt, key: Buffer.from(key, 'hex') }
			: null;
	}
	const parts = stored.split('$').slice(1);
	const numbers = (list: string) =>
		Object.fromEntries(
			list
				.split(',')
				.map((pair) => pair.split('='))
				.map(([k, v]) => [k, Number(v)])
		);
	try {
		if (parts[0] === 'scrypt' && parts.length === 4) {
			const { ln, r, p } = numbers(parts[1]);
			return { kind: 'scrypt', ln, r, p, salt: fromB64(parts[2]), key: fromB64(parts[3]) };
		}
		if (parts[0] === 'pbkdf2-sha256' && parts.length === 4)
			return {
				kind: 'pbkdf2',
				iterations: Number(parts[1]),
				salt: fromAb64(parts[2]),
				key: fromAb64(parts[3])
			};
		if (parts[0] === 'argon2id' && parts.length === 5) {
			const { m, t, p } = numbers(parts[2]);
			return {
				kind: 'argon2id',
				memoryKiB: m,
				passes: t,
				parallelism: p,
				salt: fromB64(parts[3]),
				key: fromB64(parts[4])
			};
		}
	} catch {
		return null;
	}
	return null;
}

const sane = (value: number, min: number, max: number) =>
	Number.isInteger(value) && value >= min && value <= max;

/**
 * Hashes with the algorithm you choose and checks hashes made with any of the ones chakana knows (and with the format it used before
 * hashes described themselves), so changing the algorithm never locks anybody out: with `needsRehash`, the next sign-in upgrades it.
 *
 * Hashes are written in the standard `$algorithm$parameters$salt$hash` form, which other languages verify: `argon2-cffi` and `passlib`
 * in Python, for one. That is what lets a backend written in something else check a password chakana stored.
 */
class AlgorithmHasher implements PasswordHasher {
	readonly #spec: Required<Omit<HashSpec, 'algorithm'>> & { algorithm: HashAlgorithm };

	constructor(spec: HashSpec) {
		this.#spec = {
			ln: 15,
			r: 8,
			p: 1,
			iterations: 600_000,
			memoryKiB: 19_456,
			passes: 2,
			parallelism: 1,
			upgrade: true,
			...spec
		};
		const s = this.#spec;
		if (s.algorithm === 'argon2id') needArgon2();
		if (s.algorithm === 'scrypt' && !(sane(s.ln, 10, 22) && sane(s.r, 1, 64) && sane(s.p, 1, 16)))
			throw new Error('scrypt: ln must be 10 to 22, r 1 to 64 and p 1 to 16');
		if (s.algorithm === 'pbkdf2' && !sane(s.iterations, 1000, 100_000_000))
			throw new Error('pbkdf2: iterations must be a whole number of at least 1000');
		if (
			s.algorithm === 'argon2id' &&
			!(sane(s.memoryKiB, 8, 4_194_304) && sane(s.passes, 1, 100) && sane(s.parallelism, 1, 64))
		)
			throw new Error('argon2id: memoryKiB, passes and parallelism must be whole numbers in range');
	}

	async hash(password: string) {
		const s = this.#spec;
		const salt = crypto.randomBytes(SALT_LENGTH);
		if (s.algorithm === 'scrypt')
			return `$scrypt$ln=${s.ln},r=${s.r},p=${s.p}$${b64(salt)}$${b64(await scryptKey(password, salt, s.ln, s.r, s.p))}`;
		if (s.algorithm === 'pbkdf2')
			return `$pbkdf2-sha256$${s.iterations}$${ab64(salt)}$${ab64(await pbkdf2Key(password, salt, s.iterations))}`;
		const key = await argon2Key(password, salt, s.memoryKiB, s.passes, s.parallelism);
		return `$argon2id$v=19$m=${s.memoryKiB},t=${s.passes},p=${s.parallelism}$${b64(salt)}$${b64(key)}`;
	}

	async verify(password: string, stored: string) {
		const h = parse(stored);
		if (!h) return false;
		if (h.kind === 'legacy')
			return same(
				await run<Buffer>((done) => crypto.scrypt(password, h.salt, h.key.length, done)),
				h.key
			);
		if (h.kind === 'scrypt')
			return (
				sane(h.ln, 1, 22) &&
				sane(h.r, 1, 64) &&
				sane(h.p, 1, 16) &&
				same(await scryptKey(password, h.salt, h.ln, h.r, h.p), h.key)
			);
		if (h.kind === 'pbkdf2')
			return (
				sane(h.iterations, 1, 100_000_000) &&
				same(await pbkdf2Key(password, h.salt, h.iterations), h.key)
			);
		return same(await argon2Key(password, h.salt, h.memoryKiB, h.passes, h.parallelism), h.key);
	}

	needsRehash(stored: string) {
		const s = this.#spec;
		if (!s.upgrade) return false;
		const h = parse(stored);
		if (!h || h.kind === 'legacy' || h.kind !== s.algorithm) return true;
		if (h.kind === 'scrypt') return h.ln !== s.ln || h.r !== s.r || h.p !== s.p;
		if (h.kind === 'pbkdf2') return h.iterations !== s.iterations;
		return h.memoryKiB !== s.memoryKiB || h.passes !== s.passes || h.parallelism !== s.parallelism;
	}
}

/** What `createChakana({ hasher })` accepts: an algorithm by name, a name with its cost, or an implementation of your own. */
export type HasherOption = HashAlgorithm | HashSpec | PasswordHasher;

/** Builds the hasher a `hasher` option describes. A name that does not exist is refused with a suggestion. */
export function createHasher(option: HasherOption = 'scrypt'): PasswordHasher {
	if (typeof option === 'object' && 'hash' in option && 'verify' in option) return option;
	const spec: HashSpec = typeof option === 'string' ? { algorithm: option } : option;
	if (!HASH_ALGORITHMS.includes(spec.algorithm)) {
		const hint = suggest(String(spec.algorithm), [...HASH_ALGORITHMS]);
		throw new Error(
			`createChakana: unknown hash algorithm "${String(spec.algorithm)}".${hint ? ` Did you mean "${hint}"?` : ''} Available: ${HASH_ALGORITHMS.join(', ')}.`
		);
	}
	return new AlgorithmHasher(spec);
}
