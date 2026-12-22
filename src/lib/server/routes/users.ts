import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, Cookies, ServerLoad } from '@sveltejs/kit';
import { DuplicateEmailError } from '../../errors.js';
import type { SessionUser } from '../../types.js';
import { normalizeEmail } from '../systems/accounts.js';
import type { UserSystem } from '../systems/users.js';
import type { RoutesDeps } from './shared/deps.js';
import { parseRoles, photoOf, text } from './shared/forms.js';
import { toPublic } from './shared/public-user.js';

/** The users screen, and what a person does to their own account (change password). */
export function usersRoutes(deps: RoutesDeps) {
	const { users, accounts, sessions, access, roles, t, paths } = deps;

	/** The roles someone can be given, as the options of a select. Read each time: administrators add roles while the app runs. */
	const roleChoices = async () =>
		(await roles.list()).map((role) => ({ value: role.key, label: role.label }));

	async function requireManager(session: SessionUser | null) {
		if (!session) error(401, t('errors.notAuthenticated'));
		return deps.openUsersAdmin
			? access.of(session)
			: access.require(session, 'chakana.users.manage');
	}

	const usersAdmin = {
		load: (async ({ url, locals }) => {
			const me = await requireManager(locals.user);
			const canManageAccess = me.isSuperuser;
			const id = url.searchParams.get('id');
			if (id) {
				const user = await users.findById(id);
				if (!user) error(404, t('errors.userNotFound'));
				return { users: toPublic(user), canManageAccess, roleOptions: await roleChoices() };
			}
			return {
				users: (await users.list()).map(toPublic),
				canManageAccess,
				roleOptions: await roleChoices()
			};
		}) satisfies ServerLoad,

		actions: {
			create: async ({ request, locals }) => {
				const me = await requireManager(locals.user);
				const data = await request.formData();
				const firstName = text(data, 'firstName');
				const lastName = text(data, 'lastName');
				const email = text(data, 'email');
				const password = text(data, 'password');
				if (!firstName || !lastName || !email || !password)
					return fail(400, { error: t('errors.allFieldsRequired') });

				// Only superusers grant access: anyone else's form never carries these fields.
				const grants = me.isSuperuser
					? {
							isSuperuser: data.has('isSuperuser'),
							roles: parseRoles(
								data,
								(await roleChoices()).map((role) => role.value)
							)
						}
					: {};
				try {
					await accounts.createUser({
						firstName,
						lastName,
						email,
						passwordHash: await deps.hasher.hash(password),
						photo: await photoOf(data),
						...grants
					});
				} catch (err) {
					if (err instanceof DuplicateEmailError)
						return fail(409, { error: t('errors.emailInUse') });
					throw err;
				}
				return { success: true };
			},

			read: async ({ request, locals }) => {
				await requireManager(locals.user);
				const id = text(await request.formData(), 'id');
				if (!id) return fail(400, { error: t('errors.userIdRequired') });
				const user = await users.findById(id);
				if (!user) return fail(404, { error: t('errors.userNotFound') });
				return { user: toPublic(user) };
			},

			update: async ({ request, locals }) => {
				const me = await requireManager(locals.user);
				const data = await request.formData();
				const id = text(data, 'id');
				if (!id) return fail(400, { error: t('errors.userIdRequired') });
				const existing = await users.findById(id);
				if (!existing) return fail(404, { error: t('errors.userNotFound') });

				const patch: Parameters<UserSystem['update']>[1] = {};
				for (const field of ['firstName', 'lastName', 'email'] as const) {
					const value = text(data, field);
					if (value) patch[field] = field === 'email' ? normalizeEmail(value) : value;
				}
				patch.isActive = data.has('isActive');
				if (me.isSuperuser) {
					patch.roles = parseRoles(
						data,
						(await roleChoices()).map((role) => role.value)
					);
					// Nobody removes their own superuser flag, so the system never loses its last one.
					const isSelf = existing.id === locals.user?.id || existing.email === locals.user?.email;
					if (!isSelf) patch.isSuperuser = data.has('isSuperuser');
				}
				const photo = await photoOf(data);
				if (photo) patch.photo = photo;

				try {
					await users.update(id, patch);
				} catch (err) {
					if (err instanceof DuplicateEmailError)
						return fail(409, { error: t('errors.emailInUse') });
					throw err;
				}
				return { success: true };
			},

			deactivate: async ({ request, locals }) => {
				await requireManager(locals.user);
				const id = text(await request.formData(), 'id');
				if (!id) return fail(400, { error: t('errors.userIdRequired') });
				if (!(await users.update(id, { isActive: false })))
					return fail(404, { error: t('errors.userNotFound') });
				await sessions.revokeAll(id);
				return { success: true };
			},

			changePassword: async ({ request, locals, cookies }) => {
				const session = locals.user;
				if (!session) return fail(401, { error: t('errors.notAuthenticated') });
				const data = await request.formData();
				const current = String(data.get('currentPassword') ?? '');
				const next = String(data.get('newPassword') ?? '');
				const repeat = String(data.get('repeatPassword') ?? '');
				if (!current || !next || !repeat)
					return fail(400, { error: t('errors.allFieldsRequired') });
				if (next !== repeat) return fail(400, { error: t('errors.passwordsDontMatch') });

				const me = session.id
					? await users.findById(session.id)
					: await users.findByEmail(normalizeEmail(session.email));
				if (!me) return fail(404, { error: t('errors.userNotFound') });
				const result = await accounts.changePassword(me.id, current, next);
				if (result === 'inactive') return fail(403, { error: t('errors.accountInactive') });
				if (result === 'wrong-password')
					return fail(400, { error: t('errors.currentPasswordWrong') });
				if (result === 'missing') return fail(404, { error: t('errors.userNotFound') });

				await deps.emit('chakana.password-changed', { userId: me.id, email: me.email });
				await sessions.revokeAll(me.id);
				await sessions.end(cookies as Cookies);
				redirect(303, paths.login);
			},

			resetPassword: async ({ request, locals, url }) => {
				const session = locals.user;
				if (!session) return fail(401, { error: t('errors.notAuthenticated') });
				const id = text(await request.formData(), 'id');
				if (!id) return fail(400, { error: t('errors.userIdRequired') });
				const target = await users.findById(id);
				if (!target) return fail(404, { error: t('errors.userNotFound') });
				if (normalizeEmail(target.email) === normalizeEmail(session.email)) {
					return fail(400, { error: t('errors.useChangePasswordForSelf') });
				}
				if (!target.isActive) return fail(400, { error: t('errors.accountInactive') });
				await accounts.requestPasswordReset(target.email, url.origin);
				return { success: true };
			}
		} satisfies Actions
	};

	return usersAdmin;
}
