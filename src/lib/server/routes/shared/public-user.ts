import type { User } from '../../../types.js';

/** A user as the browser may see it: never the password hash. */
export type PublicUser = Omit<User, 'passwordHash'>;

export function toPublic(user: User): PublicUser {
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	const { passwordHash, ...rest } = user;
	return rest;
}
