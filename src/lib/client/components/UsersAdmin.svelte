<script lang="ts">
	import { useMessages } from '@pacha-cms/core/client';
	import { chakanaMessages } from '../../messages/index.js';
	import { page } from '$app/state';
	import { GenericCRUD } from 'viracocha';
	import type { InterfaceMetadata } from 'viracocha';
	import ChangePasswordModal from './ChangePasswordModal.svelte';
	import ResetPasswordModal from './ResetPasswordModal.svelte';
	import { userMetadata } from '../meta.js';
	import type { UserRow } from '../meta.js';

	type Option = { value: string; label: string };

	let {
		data,
		form = null,
		meta,
		icon,
		keyIcon,
		resetIcon,
		labelOne,
		labelMany,
		allowCreate = true
	}: {
		/** What `chakana.routes.users.load` returned. */
		data: { users?: UserRow[] | UserRow; canManageAccess: boolean; roleOptions: Option[] };
		form?: { error?: string } | null;
		/** Replaces the default fields. Start from `userMetadata(...)` and change what you need. */
		meta?: InterfaceMetadata<UserRow>;
		icon?: unknown;
		keyIcon?: unknown;
		resetIcon?: unknown;
		/** @default the "User" of the language */
		labelOne?: string;
		/** @default the "Users" of the language */
		labelMany?: string;
		/** `false` when accounts are created elsewhere (a sign-up page that also makes a profile, say). */
		allowCreate?: boolean;
	} = $props();

	const t = useMessages(chakanaMessages);

	// Only superusers see the access fields in the forms.
	const fields = $derived.by(() => {
		const base = meta ?? userMetadata(data.roleOptions, t);
		if (data.canManageAccess) return base;
		return {
			...base,
			isSuperuser: { ...base.isSuperuser, excludedFromCreate: true, excludedFromUpdate: true },
			roles: { ...base.roles, excludedFromCreate: true, excludedFromUpdate: true }
		};
	});

	const me = $derived(page.data.user?.email);

	const changePassword = $derived({
		label: t('users.changePassword'),
		icon: keyIcon,
		endpoint: '?/changePassword',
		condition: (user: UserRow) => user.isActive && user.email === me,
		view: ChangePasswordModal
	});
	const resetPassword = $derived({
		label: t('users.resetPassword'),
		icon: resetIcon,
		endpoint: '?/resetPassword',
		condition: (user: UserRow) => user.isActive && user.email !== me,
		view: ResetPasswordModal
	});
</script>

<GenericCRUD
	labelOne={labelOne ?? t('users.labelOne')}
	labelMany={labelMany ?? t('users.labelMany')}
	{icon}
	{form}
	meta={fields}
	{data}
	idKey="id"
	dataKey="users"
	creation={allowCreate ? { endpoint: '?/create' } : undefined}
	read={{ endpoint: '?/read' }}
	update={{ endpoint: '?/update' }}
	deletion={{ endpoint: '?/deactivate', confirm: true, label: t('users.deactivate') }}
	actions={{ custom: [changePassword, resetPassword] }}
/>
