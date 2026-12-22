import { authRoutes } from './auth.js';
import type { RoutesDeps } from './shared/deps.js';
import { layoutRoutes } from './layout.js';
import { rolesRoutes } from './roles.js';
import { usersRoutes } from './users.js';

export { toPublic } from './shared/public-user.js';
export type { PublicUser } from './shared/public-user.js';
export type { RoutesDeps } from './shared/deps.js';

/**
 * Ready-made `load` and `actions` for the pages a host app needs. A route file is one line:
 *   export const { load, actions } = chakana.routes.login;
 */
export function createRoutes(deps: RoutesDeps) {
	return {
		...authRoutes(deps),
		users: usersRoutes(deps),
		roles: rolesRoutes(deps),
		...layoutRoutes(deps)
	};
}
