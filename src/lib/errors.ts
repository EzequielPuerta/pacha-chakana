/** Raised by the user system when an email is already taken. */
export class DuplicateEmailError extends Error {
	constructor(readonly email: string) {
		super(`Email already in use: ${email}`);
		this.name = 'DuplicateEmailError';
	}
}

export class DuplicateSlugError extends Error {
	constructor(readonly slug: string) {
		super(`Tenant slug already in use: ${slug}`);
		this.name = 'DuplicateSlugError';
	}
}

/** The key of a role is taken, by a built-in role or by a custom one. */
export class DuplicateRoleError extends Error {
	constructor(readonly key: string) {
		super(`Role already exists: ${key}`);
		this.name = 'DuplicateRoleError';
	}
}

/** A role the roles system refuses to write: a key that is not valid, or an empty label. */
export class InvalidRoleError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'InvalidRoleError';
	}
}

/** A role cannot grant a permission nobody declared. `suggestion` is the closest one that exists, when there is one. */
export class UnknownPermissionError extends Error {
	constructor(
		readonly permission: string,
		readonly suggestion?: string
	) {
		super(
			`Unknown permission "${permission}"${suggestion ? `. Did you mean "${suggestion}"?` : ''}`
		);
		this.name = 'UnknownPermissionError';
	}
}

/** Internal (built-in) roles come from code, the config or a plugin: they cannot be edited or deleted as data. */
export class BuiltInRoleError extends Error {
	constructor(readonly key: string) {
		super(`Role "${key}" is internal (built in) and cannot be modified`);
		this.name = 'BuiltInRoleError';
	}
}

/** A role someone still has cannot be deleted. `holders` is how many people (or memberships) have it. */
export class RoleInUseError extends Error {
	constructor(
		readonly key: string,
		readonly holders: number
	) {
		super(`Role "${key}" is still assigned to ${holders} ${holders === 1 ? 'person' : 'people'}`);
		this.name = 'RoleInUseError';
	}
}
