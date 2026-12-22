import { defineSystem } from '@pacha-cms/core';
import { DuplicateEmailError } from '../../errors.js';
import type { UserSystem } from './users.js';
import type { NewUser, User } from '../../types.js';
import { hmacSign, safeEqual } from '../security/primitives.js';
import type { PasswordHasher } from '../security/passwordHasher.js';

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export interface AccountsConfig {
	users: UserSystem;
	hasher: PasswordHasher;
	secret: () => string;
	superAdmin?: () => { email?: string; password?: string; photo?: string | null };
	resetTtlSeconds: number;
	sendReset?: (email: string, resetUrl: string) => Promise<void> | void;
	resetPath: string;
	registration: { enabled: boolean; defaultRoles: string[] };
}

export type RegisterInput = {
	email: string;
	password: string;
	firstName: string;
	lastName?: string;
	extra?: Record<string, unknown>;
};

/** Everything that creates or authenticates an account, independent of any route. `chakana.accounts`. */
export interface AccountSystem {
	/** Whether people may sign themselves up. */
	readonly registrationOpen: boolean;
	/** The user when email and password match an *active* account, otherwise `null`. */
	verifyCredentials(email: string, password: string): Promise<User | null>;
	/** Creates the first superuser from `superAdmin()` if it is missing. Call it once at startup. */
	seedSuperAdmin(): Promise<void>;
	/** Self-service sign up, for sites where readers have accounts. @throws DuplicateEmailError, or Error if closed. */
	register(input: RegisterInput): Promise<User>;
	hashPassword(password: string): Promise<string>;
	/** Creates a user, normalising the email. @throws DuplicateEmailError */
	createUser(input: NewUser): Promise<User>;
	/** `false` when the current password is wrong or the account cannot log in. */
	changePassword(
		userId: string,
		current: string,
		next: string
	): Promise<'ok' | 'wrong-password' | 'inactive' | 'missing'>;
	/** Emails a reset link. `false` for unknown or inactive accounts (callers should not reveal that). */
	requestPasswordReset(email: string, origin: string): Promise<boolean>;
	/** The email the token was issued for, when it is still valid. */
	verifyResetToken(token: string): Promise<string | null>;
	resetPasswordWithToken(token: string, newPassword: string): Promise<boolean>;
}

/** The token: ask for it with `pacha.system(AccountSystem)`. */
export const AccountSystem = defineSystem<AccountSystem>('chakana.accounts');

/** The one implementation of `AccountSystem`. */
export class AccountSystemImplementation implements AccountSystem {
	readonly #c: AccountsConfig;

	constructor(config: AccountsConfig) {
		this.#c = config;
	}

	get registrationOpen() {
		return this.#c.registration.enabled;
	}

	/** The user when email and password match an *active* account, otherwise `null`. */
	async verifyCredentials(email: string, password: string): Promise<User | null> {
		const user = await this.#c.users.findByEmail(normalizeEmail(email));
		if (!user?.passwordHash || !user.isActive) return null;
		if (!(await this.#c.hasher.verify(password, user.passwordHash))) return null;
		await this.#upgradeHash(user, password);
		return user;
	}

	/** Creates the first superuser from `superAdmin()` if it is missing. Call it once at startup. */
	async seedSuperAdmin(): Promise<void> {
		const { email: rawEmail, password, photo } = this.#c.superAdmin?.() ?? {};
		const email = rawEmail ? normalizeEmail(rawEmail) : '';
		if (!email || !password) {
			throw new Error(
				'The superadmin email and password are not set: chakana was given `superAdmin`, but it returned no email or no password (is ADMIN_EMAIL / ADMIN_PASSWORD defined?).'
			);
		}
		const existing = await this.#c.users.findByEmail(email);
		if (existing) {
			if (!existing.isSuperuser) await this.#c.users.update(existing.id, { isSuperuser: true });
			return;
		}
		await this.#c.users.create({
			firstName: 'Super',
			lastName: 'Admin',
			email,
			passwordHash: await this.#c.hasher.hash(password),
			photo: photo ?? null,
			isSuperuser: true
		});
	}

	/** Self-service sign up, for sites where readers have accounts. @throws DuplicateEmailError, or Error if closed. */
	async register(input: RegisterInput): Promise<User> {
		if (!this.#c.registration.enabled) throw new Error('Registration is closed');
		return this.createUser({
			email: input.email,
			firstName: input.firstName,
			lastName: input.lastName,
			passwordHash: await this.#c.hasher.hash(input.password),
			roles: this.#c.registration.defaultRoles,
			extra: input.extra
		});
	}

	hashPassword(password: string): Promise<string> {
		return this.#c.hasher.hash(password);
	}

	/** Creates a user, normalising the email. @throws DuplicateEmailError */
	createUser(input: NewUser): Promise<User> {
		return this.#c.users.create({ ...input, email: normalizeEmail(input.email) });
	}

	/** If the stored hash is of an older algorithm or a lower cost than the one chosen, replaces it now that we hold the password. Never blocks a sign-in. */
	async #upgradeHash(user: User, password: string): Promise<void> {
		if (!this.#c.hasher.needsRehash?.(user.passwordHash)) return;
		try {
			await this.#c.users.update(user.id, { passwordHash: await this.#c.hasher.hash(password) });
		} catch {
			// The person is signed in either way; the hash is upgraded the next time.
		}
	}

	/** `false` when the current password is wrong or the account cannot log in. */
	async changePassword(
		userId: string,
		current: string,
		next: string
	): Promise<'ok' | 'wrong-password' | 'inactive' | 'missing'> {
		const user = await this.#c.users.findById(userId);
		if (!user?.passwordHash) return 'missing';
		if (!user.isActive) return 'inactive';
		if (!(await this.#c.hasher.verify(current, user.passwordHash))) return 'wrong-password';
		await this.#c.users.update(user.id, { passwordHash: await this.#c.hasher.hash(next) });
		return 'ok';
	}

	// --- password reset: a signed, single-use link ---

	/** Emails a reset link. `false` for unknown or inactive accounts (callers should not reveal that). */
	async requestPasswordReset(email: string, origin: string): Promise<boolean> {
		const user = await this.#c.users.findByEmail(normalizeEmail(email));
		if (!user?.passwordHash || !user.isActive) return false;
		const token = this.#createResetToken(user.email, user.passwordHash);
		const url = `${origin}${this.#c.resetPath}?token=${encodeURIComponent(token)}`;
		if (this.#c.sendReset) await this.#c.sendReset(user.email, url);
		else console.log(`[chakana] password reset link for ${user.email}: ${url}`);
		return true;
	}

	/** The email the token was issued for, when it is still valid. */
	async verifyResetToken(token: string): Promise<string | null> {
		return (await this.#resolveReset(token))?.email ?? null;
	}

	async resetPasswordWithToken(token: string, newPassword: string): Promise<boolean> {
		const user = await this.#resolveReset(token);
		if (!user) return false;
		await this.#c.users.update(user.id, { passwordHash: await this.#c.hasher.hash(newPassword) });
		return true;
	}

	async #resolveReset(token: string): Promise<User | null> {
		const parsed = this.#parseResetToken(token);
		if (!parsed) return null;
		const user = await this.#c.users.findByEmail(normalizeEmail(parsed.email));
		if (!user?.passwordHash || !user.isActive) return null;
		return safeEqual(parsed.fp, this.#fingerprint(user.passwordHash)) ? user : null;
	}

	#sign(value: string) {
		return hmacSign(value, this.#c.secret());
	}

	// Changes whenever the password does, which is what makes a reset link single-use.
	#fingerprint(passwordHash: string) {
		return this.#sign(`reset:${passwordHash}`);
	}

	#createResetToken(email: string, passwordHash: string): string {
		const payload = Buffer.from(
			JSON.stringify({
				email,
				fp: this.#fingerprint(passwordHash),
				exp: Date.now() + this.#c.resetTtlSeconds * 1000
			})
		).toString('base64url');
		return `${payload}.${this.#sign(payload)}`;
	}

	#parseResetToken(token: string): { email: string; fp: string } | null {
		const [payload, signature] = token.split('.');
		if (!payload || !signature || !safeEqual(signature, this.#sign(payload))) return null;
		try {
			const { email, fp, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
			if (
				typeof email !== 'string' ||
				typeof fp !== 'string' ||
				typeof exp !== 'number' ||
				Date.now() > exp
			)
				return null;
			return { email, fp };
		} catch {
			return null;
		}
	}
}

export { DuplicateEmailError };
