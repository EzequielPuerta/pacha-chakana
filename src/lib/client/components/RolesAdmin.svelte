<script lang="ts">
	import { useMessages } from '@pacha-cms/core/client';
	import { chakanaMessages } from '../../messages/index.js';
	import { GenericCRUD } from 'viracocha';
	import type { InterfaceMetadata } from 'viracocha';
	import { roleMetadata } from '../meta.js';
	import type { RoleRow } from '../meta.js';

	type Option = { value: string; label: string };

	let {
		data,
		form = null,
		meta,
		icon,
		labelOne,
		labelMany
	}: {
		/** What `chakana.routes.roles.load` returned. */
		data: { roles: RoleRow[] | RoleRow; permissionOptions: Option[] };
		form?: { error?: string } | null;
		/** Replaces the default fields. Start from `roleMetadata(...)` and change what you need. */
		meta?: InterfaceMetadata<RoleRow>;
		icon?: unknown;
		/** @default the "Role" of the language */
		labelOne?: string;
		/** @default the "Roles" of the language */
		labelMany?: string;
	} = $props();

	const t = useMessages(chakanaMessages);

	const fields = $derived(meta ?? roleMetadata(data.permissionOptions, t));

	// Internal roles come from code. They are listed here, and the server answers "this role is internal" if someone tries to change one.
</script>

<GenericCRUD
	labelOne={labelOne ?? t('roles.labelOne')}
	labelMany={labelMany ?? t('roles.labelMany')}
	{icon}
	{form}
	meta={fields}
	{data}
	idKey="id"
	dataKey="roles"
	creation={{ endpoint: '?/create' }}
	read={{ endpoint: '?/read' }}
	update={{ endpoint: '?/update' }}
	deletion={{ endpoint: '?/delete', confirm: true, label: t('roles.delete') }}
/>
