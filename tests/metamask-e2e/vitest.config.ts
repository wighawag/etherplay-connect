import {defineConfig} from 'vitest/config';

export default defineConfig({
	test: {
		// A real browser with a real MetaMask is driven from node, so the test process stays in node.
		environment: 'node',
		globals: true,
		include: ['test/**/*.test.ts'],
		// Each test bootstraps its own MetaMask (a fresh Chromium profile, the extension onboarded),
		// which alone takes tens of seconds, and then waits on real wallet popups.
		testTimeout: 240_000,
		hookTimeout: 240_000,
		// One browser at a time: several headless Chromiums with an extension each is what makes a
		// laptop swap, and the popups are matched per context anyway.
		fileParallelism: false,
	},
});
