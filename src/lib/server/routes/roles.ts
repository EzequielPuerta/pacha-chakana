import { error, fail } from '@sveltejs/kit';
import type { Actions, ServerLoad } from '@sveltejs/kit';
import {
	BuiltInRoleError,
	DuplicateRoleError,
	InvalidRoleError,
	RoleInUseError,
	UnknownPermissionError
} from '../../errors.js';
import type { SessionUser } from '../../types.js';
import type { RoutesDeps } from './shared/deps.js';
import { parseList, text } from './shared/forms.js';

/** The roles screen. */
export function rolesRoutes(deps: RoutesDeps) {
	const { access, roles, t } = deps;

	/** Anyone with `chakana.roles.manage`, and superusers. */
	async function requireRoleManager(session: SessionUser | null) {
		if (!session) error(401, t('errors.notAuthenticated'));
		return access.require(session, 'chakana.roles.manage');
	}

	/** A role row as the browser sees it: `id` is the key, which is what the CRUD screen sends back. */
	const roleRow = (role: {
		key: string;
		label: string;
		permissions: string[];
		builtIn: boolean;
	}) => ({ id: role.key, ...role });

	/** The role errors, as the answer of a form action. */
	function roleFailure(err: unknown) {
		if (err instanceof DuplicateRoleError) return fail(409, { error: t('errors.roleExists') });
		if (err instanceof InvalidRoleError) return fail(400, { error: t('errors.roleInvalid') });
		if (err instanceof UnknownPermissionError)
			return fail(400, {
				error: `${t('errors.unknownPermission')}: ${err.permission}${err.suggestion ? ` (${err.suggestion}?)` : ''}`
			});
		if (err instanceof BuiltInRoleError) return fail(400, { error: t('errors.roleBuiltIn') });
		if (err instanceof RoleInUseError) return fail(409, { error: t('errors.roleInUse') });
		throw err;
	}

	const rolesAdmin = {
		load: (async ({ url, locals }) => {
			await requireRoleManager(locals.user);
			const permissionOptions = deps
				.permissions()
				.map((permission) => ({ value: permission.key, label: permission.label }));
			// `?id=`: the screen is editing one role, which comes under the same key as the list.
			const id = url.searchParams.get('id');
			if (id) {
				const role = await roles.get(id);
				if (!role) error(404, t('errors.roleNotFound'));
				return { roles: roleRow(role), permissionOptions };
			}
			return {
				roles: (await roles.list()).map(roleRow),
				permissionOptions
			};
		}) satisfies ServerLoad,

		actions: {
			create: async ({ request, locals }) => {
				await requireRoleManager(locals.user);
				const data = await request.formData();
				try {
					await roles.create({
						key: text(data, 'key'),
						label: text(data, 'label'),
						permissions: parseList(data, 'permissions')
					});
				} catch (err) {
					return roleFailure(err);
				}
				return { success: true };
			},

			read: async ({ request, locals }) => {
				await requireRoleManager(locals.user);
				const role = await roles.get(text(await request.formData(), 'id'));
				if (!role) return fail(404, { error: t('errors.roleNotFound') });
				return { role: roleRow(role) };
			},

			update: async ({ request, locals }) => {
				await requireRoleManager(locals.user);
				const data = await request.formData();
				try {
					const role = await roles.update(text(data, 'id'), {
						label: text(data, 'label'),
						permissions: parseList(data, 'permissions')
					});
					if (!role) return fail(404, { error: t('errors.roleNotFound') });
				} catch (err) {
					return roleFailure(err);
				}
				return { success: true };
			},

			delete: async ({ request, locals }) => {
				await requireRoleManager(locals.user);
				try {
					if (!(await roles.remove(text(await request.formData(), 'id'))))
						return fail(404, { error: t('errors.roleNotFound') });
				} catch (err) {
					return roleFailure(err);
				}
				return { success: true };
			}
		} satisfies Actions
	};

	return rolesAdmin;
}
