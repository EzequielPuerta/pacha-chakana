import { AttributeType, AvatarCell, formatBoolean, formatDatetime } from 'viracocha';
import type { InterfaceMetadata } from 'viracocha';
import { defaultT } from '../messages/index.js';
import type { ChakanaT } from '../messages/index.js';
import type { PublicUser } from '../server/routes/index.js';

/** A role as the roles screen lists it: `id` is the key, which the screen sends back to edit or delete it. */
export interface RoleRow {
	id: string;
	key: string;
	label: string;
	permissions: string[];
	builtIn: boolean;
}

export type UserRow = PublicUser & {
	// Virtual form-only fields, never persisted.
	password?: string;
	currentPassword?: string;
	newPassword?: string;
};

/**
 * The columns and form fields of the users screen, as viracocha metadata.
 * Spread it and override or add entries to show your own fields (`extra` data, a handle, ...). `t` is chakana's messages, from `useMessages(chakanaMessages)`.
 */
export function userMetadata(
	roles: Array<{ value: string; label: string }> = [],
	t: ChakanaT = defaultT
) {
	return {
		photo: {
			label: t('columns.photo'),
			type: AttributeType.file,
			accept: 'image/*',
			component: AvatarCell,
			autocomplete: 'photo',
			sortable: false,
			filterable: false
		},
		firstName: {
			label: t('columns.firstName'),
			type: AttributeType.text,
			autocomplete: 'given-name',
			placeholder: t('columns.firstNameExample'),
			required: true
		},
		lastName: {
			label: t('columns.lastName'),
			type: AttributeType.text,
			autocomplete: 'family-name',
			placeholder: t('columns.lastNameExample'),
			required: true
		},
		email: {
			label: t('columns.email'),
			type: AttributeType.email,
			autocomplete: 'email',
			placeholder: 'admin@example.com',
			required: true
		},
		password: {
			label: t('columns.password'),
			type: AttributeType.password,
			required: true,
			autocomplete: 'new-password',
			excludedFromList: true,
			excludedFromRead: true,
			excludedFromUpdate: true
		},
		isActive: {
			label: t('columns.active'),
			type: AttributeType.boolean,
			formatter: formatBoolean(t('columns.yes'), t('columns.no')),
			default: true,
			required: true
		},
		isSuperuser: {
			label: t('columns.superuser'),
			type: AttributeType.boolean,
			formatter: formatBoolean(t('columns.yes'), t('columns.no')),
			default: false
		},
		roles: {
			label: t('columns.roles'),
			type: AttributeType.multiselect,
			options: roles,
			excludedFromList: roles.length === 0,
			// Show "Acceso a CLI", not the role key it is stored under.
			formatter: () => (value: unknown) =>
				(Array.isArray(value) ? value : [])
					.map((key) => roles.find((r) => r.value === key)?.label ?? String(key))
					.join(', ')
		},
		createdAt: {
			label: t('columns.created'),
			type: AttributeType.datetime,
			formatter: formatDatetime()
		},
		updatedAt: {
			label: t('columns.updated'),
			type: AttributeType.datetime,
			formatter: formatDatetime()
		}
	} satisfies InterfaceMetadata<UserRow>;
}

/**
 * The columns and form fields of the roles screen, as viracocha metadata. `permissions` are the options of the permission select
 * (what `chakana.routes.roles.load` returned as `permissionOptions`). Spread it and override what you need.
 */
export function roleMetadata(
	permissions: Array<{ value: string; label: string }> = [],
	t: ChakanaT = defaultT
) {
	return {
		key: {
			label: t('columns.roleKey'),
			type: AttributeType.text,
			placeholder: 'editor',
			required: true,
			excludedFromUpdate: true
		},
		label: {
			label: t('columns.roleName'),
			type: AttributeType.text,
			placeholder: 'Editor',
			required: true
		},
		permissions: {
			label: t('columns.permissions'),
			type: AttributeType.multiselect,
			options: permissions,
			// Show "Gestionar usuarios", not the permission key it is stored under. `*` means every permission.
			formatter: () => (value: unknown) =>
				(Array.isArray(value) ? value : [])
					.map((key) =>
						key === '*'
							? t('columns.allPermissions')
							: (permissions.find((p) => p.value === key)?.label ?? String(key))
					)
					.join(', ')
		},
		builtIn: {
			label: t('columns.origin'),
			type: AttributeType.boolean,
			formatter: () => (value: unknown) => (value ? t('columns.builtIn') : t('columns.custom')),
			excludedFromCreate: true,
			excludedFromUpdate: true
		}
	} satisfies InterfaceMetadata<RoleRow>;
}
