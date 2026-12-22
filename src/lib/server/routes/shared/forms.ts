/** Reading what a form posted. */

export const text = (data: FormData, key: string) => String(data.get(key) ?? '').trim();

export async function photoOf(data: FormData): Promise<string | undefined> {
	const file = data.get('photo') as File | null;
	if (!file || typeof file === 'string' || file.size === 0) return undefined;
	return `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString('base64')}`;
}

/** A list sent as a JSON array in one form field (what the multi-select of the CRUD screen posts). */
export function parseList(data: FormData, field: string): string[] {
	const raw = data.get(field);
	if (typeof raw !== 'string' || !raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed)
			? parsed.filter((item): item is string => typeof item === 'string')
			: [];
	} catch {
		return [];
	}
}

export function parseRoles(data: FormData, known: string[]): string[] {
	const raw = data.get('roles');
	if (typeof raw !== 'string' || !raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed)
			? parsed.filter((r): r is string => typeof r === 'string' && known.includes(r))
			: [];
	} catch {
		return [];
	}
}
