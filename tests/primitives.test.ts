import { describe, it, expect } from 'vitest';
import { safeEqual, nowSeconds, hmacSign } from '../src/lib/server/security/primitives.js';

describe('safeEqual', () => {
	it('returns true for identical strings', () => {
		expect(safeEqual('abc123', 'abc123')).toBe(true);
	});

	it('returns false for different strings of equal length', () => {
		expect(safeEqual('abc123', 'abc124')).toBe(false);
	});

	it('returns false for strings of different length', () => {
		expect(safeEqual('abc', 'abcd')).toBe(false);
	});
});

describe('nowSeconds', () => {
	it('returns the current time as whole seconds', () => {
		const before = Math.floor(Date.now() / 1000);
		const now = nowSeconds();
		expect(Number.isInteger(now)).toBe(true);
		expect(now).toBeGreaterThanOrEqual(before);
	});
});

describe('hmacSign', () => {
	it('is deterministic for the same data and secret', () => {
		expect(hmacSign('payload', 'secret')).toBe(hmacSign('payload', 'secret'));
	});

	it('produces url-safe base64 (no +, / or = characters)', () => {
		expect(hmacSign('payload', 'secret')).not.toMatch(/[+/=]/);
	});

	it('changes when the secret changes', () => {
		expect(hmacSign('payload', 'secret-a')).not.toBe(hmacSign('payload', 'secret-b'));
	});

	it('changes when the data changes', () => {
		expect(hmacSign('payload-a', 'secret')).not.toBe(hmacSign('payload-b', 'secret'));
	});
});
