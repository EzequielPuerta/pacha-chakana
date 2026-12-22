import { redirect } from '@sveltejs/kit';
import type { ServerLoad } from '@sveltejs/kit';
import type { SessionUser } from '../../types.js';
import { normalizeEmail } from '../systems/accounts.js';
import type { RoutesDeps } from './shared/deps.js';

/** What a layout needs: the guard that sends anyone without a session to the login, and the person to show. */
export function layoutRoutes(deps: RoutesDeps) {
	const { users, access, paths } = deps;

	/** For a layout: sends anyone without a session to the login page, remembering where they were going. */
	const guard = (({ locals, url }) => {
		if (!locals.user)
			redirect(303, `${paths.login}?redirectTo=${encodeURIComponent(url.pathname)}`);
	}) satisfies ServerLoad;

	/** For the root layout: the logged-in person, with fresh photo, roles and permissions from the database. */
	async function layoutUser(session: SessionUser | null) {
		if (!session) return { user: null };
		const [record, who] = await Promise.all([
			session.id ? users.findById(session.id) : users.findByEmail(normalizeEmail(session.email)),
			access.of(session)
		]);
		return {
			user: {
				...session,
				photo: record?.photo ?? undefined,
				isSuperuser: who.isSuperuser,
				roles: who.roles,
				permissions: who.permissions
			}
		};
	}

	return { guard, layoutUser };
}
