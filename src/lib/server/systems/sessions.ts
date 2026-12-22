import { createHash, randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { defineSystem } from '@pacha-cms/core';
import type { SessionRecords } from './shared/session-records.js';
import type { UserSystem } from './users.js';
import type { SessionUser, User } from '../../types.js';
import { JwtCodec } from '../security/jwt.js';
import { nowSeconds } from '../security/primitives.js';

export interface SessionsConfig {
	users: UserSystem;
	/** Present when sessions are revocable: the records behind them. */
	records?: SessionRecords;
	secret: () => string;
	name: string;
	maxAge: number;
	domain?: string;
	secure: () => boolean;
	sameSite: 'lax' | 'strict';
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** The login cookie. `chakana.sessions`. */
export interface SessionSystem {
	/** `signed`: no lookup per request, cannot be revoked before it expires. `stored`: revocable at any time. */
	readonly strategy: 'signed' | 'stored';
	/** Logs the user in: sets the cookie. */
	start(cookies: Cookies, user: User): Promise<void>;
	/** Logs out: clears the cookie (and the stored session, when there is one). */
	end(cookies: Cookies): Promise<void>;
	/** Removes the stored sessions that already expired. Nothing to do with signed cookies. Run it now and then (a daily job is plenty). */
	purgeExpired(now?: Date): Promise<void>;
	/** Ends every login of one user. Only effective with the stored strategy. */
	revokeAll(userId: string): Promise<void>;
	/** Who the cookie says is logged in, or `null`. */
	read(cookies: Cookies): Promise<SessionUser | null>;
	/** Decodes a signed-cookie token. Returns `null` for anything forged, expired or malformed. */
	parse(token: string): SessionUser | null;
}

/** The token: ask for it with `pacha.system(SessionSystem)`. */
export const SessionSystem = defineSystem<SessionSystem>('chakana.sessions');

/**
 * The one implementation of `SessionSystem`. Two strategies behind one API:
 *  - signed cookie (default): no database lookup per request, can't be revoked before it expires;
 *  - stored: a random token whose hash lives in the sessions collection, revocable at any time.
 */
export class SessionSystemImplementation implements SessionSystem {
	readonly #c: SessionsConfig;

	constructor(config: SessionsConfig) {
		this.#c = config;
	}

	get strategy(): 'signed' | 'stored' {
		return this.#c.records ? 'stored' : 'signed';
	}

	async start(cookies: Cookies, user: User): Promise<void> {
		const maxAge = this.#c.maxAge;
		if (this.#c.records) {
			const token = randomBytes(32).toString('base64url');
			await this.#c.records.create({
				id: sha256(token),
				userId: user.id,
				expiresAt: new Date(Date.now() + maxAge * 1000)
			});
			cookies.set(this.#c.name, token, { ...this.#options(), maxAge });
			return;
		}
		const iat = nowSeconds();
		const token = this.#codec().encode({
			sub: user.id,
			email: user.email,
			firstName: user.firstName,
			lastName: user.lastName,
			iat,
			exp: iat + maxAge
		});
		cookies.set(this.#c.name, token, { ...this.#options(), maxAge });
	}

	async end(cookies: Cookies): Promise<void> {
		const token = cookies.get(this.#c.name);
		if (token && this.#c.records) await this.#c.records.delete(sha256(token));
		cookies.delete(this.#c.name, this.#options());
	}

	/** Removes the stored sessions that already expired. Nothing to do with signed cookies. Run it now and then (a daily job is plenty). */
	async purgeExpired(now: Date = new Date()): Promise<void> {
		await this.#c.records?.purgeExpired(now);
	}

	/** Ends every login of one user. Only effective with the stored strategy. */
	async revokeAll(userId: string): Promise<void> {
		await this.#c.records?.deleteByUser(userId);
	}

	async read(cookies: Cookies): Promise<SessionUser | null> {
		const token = cookies.get(this.#c.name);
		if (!token) return null;
		return this.#c.records ? this.#readStored(token, this.#c.records) : this.parse(token);
	}

	/** Decodes a signed-cookie token. Returns `null` for anything forged, expired or malformed. */
	parse(token: string): SessionUser | null {
		const claims = this.#codec().decode(token);
		if (!claims || typeof claims.email !== 'string') return null;
		return {
			id: typeof claims.sub === 'string' ? claims.sub : undefined,
			email: claims.email,
			firstName: typeof claims.firstName === 'string' ? claims.firstName : '',
			lastName: typeof claims.lastName === 'string' ? claims.lastName : ''
		};
	}

	async #readStored(token: string, records: SessionRecords): Promise<SessionUser | null> {
		const session = await records.find(sha256(token));
		if (!session || session.expiresAt <= new Date()) return null;
		const user = await this.#c.users.findById(session.userId);
		if (!user?.isActive) return null;
		return { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName };
	}

	#codec() {
		return new JwtCodec(this.#c.secret());
	}

	#options() {
		return {
			path: '/',
			httpOnly: true,
			sameSite: this.#c.sameSite,
			secure: this.#c.secure(),
			domain: this.#c.domain
		};
	}
}
