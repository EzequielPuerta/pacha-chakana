import type { Resolved } from '@pacha-cms/core';
import type { PermissionDef } from '@pacha-cms/core';
import type { ChakanaT } from '../../../messages/index.js';
import type { PasswordHasher } from '../../security/passwordHasher.js';
import type { AccessSystem } from '../../systems/access.js';
import type { AccountSystem } from '../../systems/accounts.js';
import type { RoleSystem } from '../../systems/roles.js';
import type { SessionSystem } from '../../systems/sessions.js';
import type { UserSystem } from '../../systems/users.js';

export interface RoutesDeps {
	users: UserSystem;
	accounts: AccountSystem;
	sessions: SessionSystem;
	access: AccessSystem;
	hasher: PasswordHasher;
	t: ChakanaT;
	roles: RoleSystem;
	/** Every permission that exists, to build the roles screen. */
	permissions: () => Resolved<PermissionDef>[];
	paths: { login: string; home: string; allowedRedirectPrefixes: string[] };
	openUsersAdmin: boolean;
	/** Tells whoever listens (an audit trail, say) that something worth knowing happened. */
	emit: (type: string, data?: Record<string, unknown>) => Promise<void>;
}
