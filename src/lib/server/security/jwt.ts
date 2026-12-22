import { hmacSign, nowSeconds, safeEqual } from './primitives.js';

// Claim names inside the token (iss, aud, exp) are the RFC 7519 registered ones;
// every verifier library expects exactly these.

export interface JwtDecodeOptions {
	issuer?: string;
	audience?: string;
	allowNoExpiration?: boolean;
}

type JwtClaims = Record<string, unknown>;

/** Encodes and verifies HS256 JWTs with one secret. Knows nothing about our roles. */
export class JwtCodec {
	readonly #secret: string;

	constructor(secret: string) {
		this.#secret = secret;
	}

	encode(claims: JwtClaims & { exp?: number }): string {
		const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
		const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
		const signingInput = `${header}.${payload}`;
		return `${signingInput}.${hmacSign(signingInput, this.#secret)}`;
	}

	decode(token: string, options: JwtDecodeOptions = {}): JwtClaims | null {
		const parts = token.split('.');
		if (parts.length !== 3) return null;
		const [header, payload, signature] = parts;
		if (!safeEqual(signature, hmacSign(`${header}.${payload}`, this.#secret))) return null;
		try {
			if (JSON.parse(Buffer.from(header, 'base64url').toString()).alg !== 'HS256') return null;
			const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
			if (claims.exp === undefined) {
				if (!options.allowNoExpiration) return null;
			} else if (typeof claims.exp !== 'number' || nowSeconds() >= claims.exp) {
				return null;
			}
			if (options.issuer !== undefined && claims.iss !== options.issuer) return null;
			if (options.audience !== undefined && !this.#hasAudience(claims.aud, options.audience)) {
				return null;
			}
			return claims;
		} catch {
			return null;
		}
	}

	#hasAudience(aud: unknown, expected: string): boolean {
		return Array.isArray(aud) ? aud.includes(expected) : aud === expected;
	}
}
