import crypto from 'node:crypto';

export function safeEqual(a: string, b: string): boolean {
	const ab = Buffer.from(a);
	const bb = Buffer.from(b);
	if (ab.length !== bb.length) return false;
	return crypto.timingSafeEqual(ab, bb);
}

export function nowSeconds(): number {
	return Math.floor(Date.now() / 1000);
}

export function hmacSign(data: string, secret: string): string {
	return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}
