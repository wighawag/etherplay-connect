import {afterEach, describe, expect, it, vi} from 'vitest';
import viteConfig from '../vite.config.js';

/** `state.ts` reads the URL when it is first evaluated, so each case loads a fresh copy. */
async function stateFor(origin: string) {
	const query = new URLSearchParams({type: 'mnemonic', 'account-type': 'ethereum', id: '1', origin});
	window.history.replaceState({}, '', `/login/?${query}`);
	vi.resetModules();
	return import('../login/src/lib/state');
}

describe('what a link can make the login page do', () => {
	afterEach(() => {
		window.history.replaceState({}, '', '/');
	});

	it('starts no sign-in for an origin that is not a web origin', async () => {
		const state = (await stateFor('javascript:alert(1)//')) as any;
		expect((window as any).authProvider).toBeUndefined();
		expect(JSON.stringify(state)).toContain('invalid origin');
	});

	it('starts one for a web origin', async () => {
		await stateFor('http://localhost:5173');
		expect((window as any).authProvider).toBeDefined();
	});

	it('builds with the plugin that removes the debug loader', () => {
		const {plugins} = (viteConfig as any)({mode: 'production', command: 'build'});
		expect(plugins.flat().map((p: any) => p?.name)).toContain('etherplay-strip-debug-loader');
	});
});
