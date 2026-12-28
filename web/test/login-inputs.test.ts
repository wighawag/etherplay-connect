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

	it("asks a packaged app's user before leaving for the identity provider, and nobody else", async () => {
		const oauth = {
			type: 'oauth',
			'oauth-provider': 'google',
			'oauth-redirection': 'true',
			'account-type': 'ethereum',
			id: '1',
			origin: 'http://localhost:5173',
		};
		for (const [extra, asked] of [
			[{'system-browser': 'loopback'}, true],
			[{'system-browser': 'app-link'}, true],
			[{'system-browser': 'app-link', 'oauth-callback': 'true'}, false],
			[{'system-browser': 'nonsense'}, false],
			[{}, false],
		] as const) {
			window.history.replaceState({}, '', `/login/?${new URLSearchParams({...oauth, ...extra})}`);
			vi.resetModules();
			const {fromProps} = await import('../login/src/lib/state');
			expect(!!fromProps?.startOAuth, JSON.stringify(extra)).toBe(asked);
		}
	});

	it('builds with the plugin that removes the debug loader', () => {
		const {plugins} = (viteConfig as any)({mode: 'production', command: 'build'});
		expect(plugins.flat().map((p: any) => p?.name)).toContain('etherplay-strip-debug-loader');
	});
});
