import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, ServerLoad } from '@sveltejs/kit';
import { DuplicateEmailError } from '../../errors.js';
import { normalizeEmail } from '../systems/accounts.js';
import type { RoutesDeps } from './shared/deps.js';
import { text } from './shared/forms.js';

/** Signing in and out, resetting a password and registering: the screens of someone who is not in yet. */
export function authRoutes(deps: RoutesDeps) {
	const { accounts, sessions, t, paths } = deps;

	const safeRedirect = (target: string | null) => {
		if (!target || !target.startsWith('/') || target.startsWith('//') || target.startsWith('/\\'))
			return paths.home;
		return paths.allowedRedirectPrefixes.some((prefix) => target.startsWith(prefix))
			? target
			: paths.home;
	};

	const login = {
		load: (({ locals }) => {
			if (locals.user) redirect(303, paths.home);
		}) satisfies ServerLoad,
		actions: {
			login: async ({ request, cookies, url }) => {
				const data = await request.formData();
				const email = String(data.get('email') ?? '');
				const password = String(data.get('password') ?? '');
				const user = await accounts.verifyCredentials(email, password);
				if (!user) {
					await deps.emit('chakana.login-failed', { email: normalizeEmail(email) });
					return fail(401, { email, error: t('errors.invalidCredentials') });
				}
				await sessions.start(cookies, user);
				await deps.emit('chakana.login', { userId: user.id, email: user.email });
				redirect(303, safeRedirect(url.searchParams.get('redirectTo')));
			},
			forgotPassword: async ({ request, url }) => {
				const data = await request.formData();
				const email = text(data, 'email');
				if (!email) return fail(400, { forgot: true, email, error: t('errors.emailRequired') });
				await accounts.requestPasswordReset(email, url.origin);
				// Same answer whether or not the account exists, so the form can't be used to probe emails.
				return { forgot: true, sent: true };
			}
		} satisfies Actions
	};

	const logout = {
		actions: {
			default: async ({ cookies, locals }) => {
				if (locals.user)
					await deps.emit('chakana.logout', { userId: locals.user.id, email: locals.user.email });
				await sessions.end(cookies);
				redirect(303, paths.login);
			}
		} satisfies Actions
	};

	const resetPassword = {
		load: (async ({ url }) => {
			const token = url.searchParams.get('token') ?? '';
			const email = token ? await accounts.verifyResetToken(token) : null;
			return { token, valid: email !== null, email };
		}) satisfies ServerLoad,
		actions: {
			default: async ({ request }) => {
				const data = await request.formData();
				const token = String(data.get('token') ?? '');
				const newPassword = text(data, 'newPassword');
				const repeatPassword = text(data, 'repeatPassword');
				if (!newPassword || !repeatPassword)
					return fail(400, { error: t('errors.allFieldsRequired') });
				if (newPassword !== repeatPassword)
					return fail(400, { error: t('errors.passwordsDontMatch') });
				if (!(await accounts.resetPasswordWithToken(token, newPassword))) {
					return fail(400, { error: t('errors.resetLinkInvalid') });
				}
				redirect(303, paths.login);
			}
		} satisfies Actions
	};

	const register = {
		load: (({ locals }) => {
			if (!accounts.registrationOpen) error(404, 'Not found');
			if (locals.user) redirect(303, paths.home);
		}) satisfies ServerLoad,
		actions: {
			default: async ({ request, cookies }) => {
				if (!accounts.registrationOpen) return fail(403, { error: t('errors.registrationClosed') });
				const data = await request.formData();
				const input = {
					email: text(data, 'email'),
					password: String(data.get('password') ?? ''),
					firstName: text(data, 'firstName'),
					lastName: text(data, 'lastName')
				};
				if (!input.email || !input.password || !input.firstName || !input.lastName) {
					return fail(400, { email: input.email, error: t('errors.allFieldsRequired') });
				}
				try {
					const user = await accounts.register(input);
					await sessions.start(cookies, user);
					await deps.emit('chakana.registered', { userId: user.id, email: user.email });
				} catch (err) {
					if (err instanceof DuplicateEmailError)
						return fail(409, { email: input.email, error: t('errors.emailInUse') });
					throw err;
				}
				redirect(303, paths.home);
			}
		} satisfies Actions
	};

	return { login, logout, resetPassword, register };
}
