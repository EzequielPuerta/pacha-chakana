import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
	plugins: [svelte()],
	resolve: { alias: { $lib: resolve('./src/lib') }, conditions: ['svelte'] },
	test: { include: ['tests/**/*.test.ts'], environment: 'node' }
});
