import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {get} from 'sveltore';

// A callback URL carries credentials, and anybody can write one: a link with the attacker's own
// signed whoever opened it into the attacker's account.

const sdk = vi.hoisted(() => ({
	initOAuth: vi.fn(),
	storeCredentials: vi.fn(),
	signMessage: vi.fn(),
}));

vi.mock('@openfort/openfort-js', () => {
	class Openfort {
		auth = {logout: async () => {}, initOAuth: sdk.initOAuth, storeCredentials: sdk.storeCredentials};
		embeddedWallet = {getEmbeddedState: async () => 'ready', signMessage: sdk.signMessage};
		async waitForInitialization() {}
	}
	return {
		Openfort,
		SessionError: class extends Error {},
		AccountTypeEnum: {},
		ChainTypeEnum: {},
		EmbeddedState: {READY: 'ready'},
		OAuthProvider: {GOOGLE: 'google'},
		RecoveryMethod: {},
		OPENFORT_AUTH_ERROR_CODES: {},
	};
});

const {createOpenfortProvider} = await import('../src/index.js');

const mechanism = {type: 'oauth', provider: {id: 'google'}, usePopup: false} as const;
const redirection = {windowOrigin: 'https://game.example', signingOrigin: 'https://game.example', id: '1'};
const HOST = 'https://accounts.example';

async function provider() {
	const p = createOpenfortProvider({
		windowOrigin: redirection.windowOrigin,
		signingOrigin: redirection.signingOrigin,
		publishableKey: 'pk',
		walletHost: HOST,
		accountGenerator: {fromMnemonicToAccount: () => ({address: '0x1', privateKey: '0x2'}), type: 'ethereum'} as never,
		encryptionSessionEndpoint: `${HOST}/api`,
	});
	await p.init();
	return p;
}

/** Start a sign-in and return the parameters the provider is asked to come back with. */
async function started() {
	await (await provider()).connect(mechanism, redirection);
	return new URL(sdk.initOAuth.mock.lastCall![0].redirectTo).searchParams;
}

describe('coming back from an OAuth provider', () => {
	beforeEach(() => {
		const kept = new Map<string, string>();
		vi.stubGlobal('window', {
			location: {href: `${HOST}/login/`, origin: HOST},
			localStorage: {getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v)},
		});
		vi.stubGlobal('location', {href: `${HOST}/login/`});
		sdk.initOAuth.mockReset().mockResolvedValue('https://accounts.google.com/');
		sdk.storeCredentials.mockReset().mockResolvedValue(undefined);
		sdk.signMessage.mockReset().mockResolvedValue(`0x${'11'.repeat(65)}`);
	});
	afterEach(() => vi.unstubAllGlobals());

	it('completes the sign-in this browser started', async () => {
		const params = await started();
		params.set('access_token', 'token');
		params.set('user_id', 'user');
		const p = await provider(); // a new document
		await p.confirmOAuth(mechanism, params, redirection);
		expect(sdk.storeCredentials).toHaveBeenCalledWith({token: 'token', userId: 'user'});
		expect(get(p).step).toBe('SignedIn');
	});

	it.each([undefined, 'invented'])('takes no credentials from a link (state: %s)', async (state) => {
		await started();
		const params = new URLSearchParams({
			access_token: 'attacker',
			user_id: 'attacker',
			...(state && {'oauth-state': state}),
		});
		const p = await provider();
		await expect(p.confirmOAuth(mechanism, params, redirection)).rejects.toThrow(/not started in this browser/);
		expect(sdk.storeCredentials).not.toHaveBeenCalled();
		expect(sdk.signMessage).not.toHaveBeenCalled();
		expect(get(p).step).not.toBe('SignedIn');
		expect(get(p).error?.message).toMatch(/not started in this browser/);
	});
});
