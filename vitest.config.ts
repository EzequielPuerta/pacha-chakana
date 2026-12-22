import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
	plugins: [svelte()],
	resolve: { alias: { $lib: resolve('./src/lib') }, conditions: ['svelte'] },
	test: {
		include: ['tests/**/*.test.ts'],
		environment: 'node',
		// vite-plugin-svelte processes @pacha-cms/core (it ships Svelte-aware exports), so the adapters have to go through
		// vite too: if they loaded their own native copy, an error they throw would not be an instance of the one the
		// plugin catches.
		server: { deps: { inline: [/@pacha-cms\//] } }
	}
});
