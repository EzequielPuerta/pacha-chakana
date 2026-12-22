import type { LayoutUser } from './types.js';

/** Client-side check against `page.data.user`, for hiding menu entries. The server still decides. */
export function can(
	user: Pick<LayoutUser, 'isSuperuser' | 'permissions'> | null | undefined,
	permission: string
): boolean {
	if (!user) return false;
	return (
		user.isSuperuser || user.permissions.includes('*') || user.permissions.includes(permission)
	);
}
