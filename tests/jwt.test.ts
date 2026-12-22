import { describe, it, expect } from 'vitest';
import { JwtCodec } from '../src/lib/server/security/jwt.js';
import { hmacSign, nowSeconds } from '../src/lib/server/security/primitives.js';

const SECRET = 'unit-test-secret';
const codec = new JwtCodec(SECRET);
const future = () => nowSeconds() + 3600;

/** Build a token by hand so we can exercise payloads the codec would never emit. */
function craft(claims: Record<string, unknown>, secret = SECRET): string {
	const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
	const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
	const signingInput = `${header}.${payload}`;
	return `${signingInput}.${hmacSign(signingInput, secret)}`;
}

describe('JwtCodec.encode', () => {
	it('produces a three-part token', () => {
		const token = codec.encode({ sub: 'a@b.c', exp: future() });
		expect(token.split('.')).toHaveLength(3);
	});

	it('encodes the HS256 header', () => {
		const token = codec.encode({ sub: 'a@b.c', exp: future() });
		const [header] = token.split('.');
		const decoded = JSON.parse(Buffer.from(header, 'base64url').toString());
		expect(decoded).toEqual({ alg: 'HS256', typ: 'JWT' });
	});

	it('round-trips arbitrary claims through decode', () => {
		const claims = { sub: 'user@example.com', iss: 'cfi-admin', role: 'x', exp: future() };
		expect(codec.decode(codec.encode(claims))).toEqual(claims);
	});

	it('produces different signatures for different secrets', () => {
		const claims = { sub: 'a@b.c', exp: future() };
		expect(codec.encode(claims)).not.toBe(new JwtCodec('other-secret').encode(claims));
	});
});

describe('JwtCodec.decode', () => {
	it('returns null when verified with the wrong secret', () => {
		const token = codec.encode({ sub: 'a@b.c', exp: future() });
		expect(new JwtCodec('wrong-secret').decode(token)).toBeNull();
	});

	it('returns null when the payload has been tampered with', () => {
		const token = codec.encode({ sub: 'a@b.c', exp: future() });
		const [header, , signature] = token.split('.');
		const forged = Buffer.from(JSON.stringify({ sub: 'evil@b.c', exp: future() })).toString(
			'base64url'
		);
		expect(codec.decode(`${header}.${forged}.${signature}`)).toBeNull();
	});

	it('returns null for a token that is not three parts', () => {
		expect(codec.decode('only.two')).toBeNull();
	});

	it('returns null for an expired token', () => {
		expect(codec.decode(craft({ sub: 'a@b.c', exp: nowSeconds() - 1 }))).toBeNull();
	});

	it('treats a token expiring exactly now as expired', () => {
		expect(codec.decode(craft({ sub: 'a@b.c', exp: nowSeconds() }))).toBeNull();
	});

	it('returns null when exp is not a number', () => {
		expect(codec.decode(craft({ sub: 'a@b.c', exp: 'soon' }))).toBeNull();
	});

	it('returns null when exp is missing', () => {
		expect(codec.decode(craft({ sub: 'a@b.c' }))).toBeNull();
	});

	it('accepts a token without exp when allowNoExpiration is set', () => {
		const claims = { sub: 'a@b.c' };
		expect(codec.decode(craft(claims), { allowNoExpiration: true })).toEqual(claims);
	});

	it('still rejects an invalid or expired exp when allowNoExpiration is set', () => {
		const options = { allowNoExpiration: true };
		expect(codec.decode(craft({ sub: 'a@b.c', exp: 'soon' }), options)).toBeNull();
		expect(codec.decode(craft({ sub: 'a@b.c', exp: nowSeconds() - 1 }), options)).toBeNull();
	});

	it('returns null when the payload is not valid JSON', () => {
		const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
		const payload = Buffer.from('not-json').toString('base64url');
		const signingInput = `${header}.${payload}`;
		const token = `${signingInput}.${hmacSign(signingInput, SECRET)}`;
		expect(codec.decode(token)).toBeNull();
	});
});

describe('JwtCodec.decode algorithm check', () => {
	/** Sign an arbitrary header with the real secret, so only the alg is wrong. */
	function craftWithHeader(header: Record<string, unknown>): string {
		const h = Buffer.from(JSON.stringify(header)).toString('base64url');
		const p = Buffer.from(JSON.stringify({ sub: 'a@b.c', exp: future() })).toString('base64url');
		return `${h}.${p}.${hmacSign(`${h}.${p}`, SECRET)}`;
	}

	it('accepts the HS256 header', () => {
		expect(codec.decode(craftWithHeader({ alg: 'HS256', typ: 'JWT' }))).not.toBeNull();
	});

	it('rejects a validly signed token whose header claims another algorithm', () => {
		expect(codec.decode(craftWithHeader({ alg: 'HS512', typ: 'JWT' }))).toBeNull();
	});

	it('rejects alg "none"', () => {
		expect(codec.decode(craftWithHeader({ alg: 'none', typ: 'JWT' }))).toBeNull();
	});

	it('rejects a header without alg', () => {
		expect(codec.decode(craftWithHeader({ typ: 'JWT' }))).toBeNull();
	});
});

describe('JwtCodec.decode issuer and audience', () => {
	const claims = { sub: 'a@b.c', iss: 'cfi-admin', aud: 'cfi-backend', exp: future() };

	it('ignores iss and aud when no options are given', () => {
		expect(codec.decode(craft(claims))).toEqual(claims);
	});

	it('accepts a matching issuer and audience', () => {
		const options = { issuer: 'cfi-admin', audience: 'cfi-backend' };
		expect(codec.decode(craft(claims), options)).toEqual(claims);
	});

	it('rejects a different issuer', () => {
		expect(codec.decode(craft(claims), { issuer: 'other' })).toBeNull();
	});

	it('rejects a token without an issuer when one is required', () => {
		const noIssuer = { sub: claims.sub, aud: claims.aud, exp: claims.exp };
		expect(codec.decode(craft(noIssuer), { issuer: 'cfi-admin' })).toBeNull();
	});

	it('rejects a different audience', () => {
		expect(codec.decode(craft(claims), { audience: 'other' })).toBeNull();
	});

	it('accepts an audience listed in an aud array', () => {
		const token = craft({ ...claims, aud: ['x', 'cfi-backend'] });
		expect(codec.decode(token, { audience: 'cfi-backend' })).not.toBeNull();
	});

	it('rejects an aud array that does not contain the audience', () => {
		const token = craft({ ...claims, aud: ['x', 'y'] });
		expect(codec.decode(token, { audience: 'cfi-backend' })).toBeNull();
	});
});
