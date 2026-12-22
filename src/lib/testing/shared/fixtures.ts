import { afterEach } from 'vitest';

export interface Fixture<S> {
	system: S;
	cleanup?: () => Promise<void> | void;
}
export type SystemFactory<S> = () => Promise<Fixture<S>> | Fixture<S>;

/** Opens a fresh system per test, and cleans every one up after it. */
export function withFixture<S>(factory: SystemFactory<S>) {
	const cleanups: Array<() => Promise<void> | void> = [];
	afterEach(async () => {
		while (cleanups.length) await cleanups.pop()!();
	});
	return async (): Promise<S> => {
		const { system, cleanup } = await factory();
		if (cleanup) cleanups.push(cleanup);
		return system;
	};
}
