import {describe, it, expect, vi, beforeEach} from 'vitest';
import {get} from 'sveltore';

/**
 * The email sign-in must reach the code screen, or say why it did not. Never a spinner.
 *
 * Measured on the live host (2026-12-09, demo-fixes DF5): with a stale Openfort session in
 * storage, `user.get()` makes the SDK's `validateCredentials` throw a TypeError on the null body
 * of an expired session (fixed upstream in 2.x, still in 1.6.0). The SDK clears the session and
 * rethrows. When only SessionError counted as "signed out", `connect()` rejected before
 * `WaitingForOTP`, nothing was shown, the popup spun, and no code was sent. The next attempt found
 * the session cleared and worked.
 */

const sdk = vi.hoisted(() => ({
	userGet: vi.fn(),
	logout: vi.fn(),
	requestEmailOtp: vi.fn(),
	getEmbeddedState: vi.fn(),
}));

vi.mock('@openfort/openfort-js', () => {
	class SessionError extends Error {}
	class Openfort {
		user = {get: sdk.userGet};
		auth = {logout: sdk.logout, requestEmailOtp: sdk.requestEmailOtp};
		embeddedWallet = {getEmbeddedState: sdk.getEmbeddedState};
		async waitForInitialization() {}
	}
	return {
		Openfort,
		SessionError,
		AccountTypeEnum: {},
		ChainTypeEnum: {},
		EmbeddedState: {},
		OAuthProvider: {},
		RecoveryMethod: {},
		OPENFORT_AUTH_ERROR_CODES: {},
	};
});

const {createOpenfortProvider} = await import('../src/index.js');
const {SessionError} = await import('@openfort/openfort-js');

function provider() {
	return createOpenfortProvider({
		windowOrigin: 'https://game.example',
		signingOrigin: 'https://game.example',
		publishableKey: 'pk_test_00000000-0000-0000-0000-000000000000',
		walletHost: 'https://accounts.example',
		accountGenerator: {} as never,
		encryptionSessionEndpoint: 'https://accounts.example/api',
	});
}

const mechanism = {type: 'email', email: 'someone@example.com', mode: 'otp'} as const;

describe('email sign-in, before the code is sent', () => {
	beforeEach(() => {
		sdk.userGet.mockReset();
		sdk.logout.mockReset().mockResolvedValue(undefined);
		sdk.requestEmailOtp.mockReset().mockResolvedValue(undefined);
		sdk.getEmbeddedState.mockReset();
	});

	it('sends the code when there is no session', async () => {
		sdk.userGet.mockRejectedValue(new SessionError('Must be logged in to validate and refresh token'));
		const p = provider();
		await p.init();
		await p.connect(mechanism);

		expect(get(p).step).toBe('WaitingForOTP');
		expect(sdk.requestEmailOtp).toHaveBeenCalledWith({email: mechanism.email});
	});

	it('sends the code when a stale session fails to validate with something other than a SessionError', async () => {
		sdk.userGet.mockRejectedValue(new TypeError("Cannot read properties of null (reading 'session')"));
		const p = provider();
		await p.init();
		await p.connect(mechanism);

		expect(get(p).step).toBe('WaitingForOTP');
		expect(get(p).error).toBeUndefined();
		expect(sdk.logout).toHaveBeenCalled();
		expect(sdk.requestEmailOtp).toHaveBeenCalledWith({email: mechanism.email});
	});

	it('says so when the code could not be requested, rather than claiming it is on its way', async () => {
		sdk.userGet.mockRejectedValue(new SessionError('no session'));
		sdk.requestEmailOtp.mockRejectedValue(new Error('Network Error'));
		const p = provider();
		await p.init();
		await p.connect(mechanism);

		expect(get(p).step).toBe('EmailToProvide');
		expect(get(p).error?.message).toMatch(/could not send/i);
	});

	it('says so when anything else fails before the code screen, rather than leaving a spinner', async () => {
		// Signed in as someone else, and signing them out fails.
		sdk.userGet.mockResolvedValue({id: 'pla_other', email: 'other@example.com'});
		sdk.logout.mockRejectedValue(new Error('boom'));
		const p = provider();
		await p.init();
		await p.connect(mechanism);

		expect(get(p).step).toBe('EmailToProvide');
		expect(get(p).error?.message).toBeTruthy();
	});

	it('signs out when finishing a stored session fails, so trying again sends a code', async () => {
		// Signed in as this very email, but finishing the sign-in fails (the SDK's wallet setup).
		sdk.userGet.mockResolvedValue({id: 'pla_same', email: mechanism.email});
		sdk.getEmbeddedState.mockRejectedValue(new Error('wallet setup failed'));
		sdk.logout.mockImplementation(async () => {
			sdk.userGet.mockRejectedValue(new SessionError('signed out'));
		});
		const p = provider();
		await p.init();
		await p.connect(mechanism);

		expect(get(p).step).toBe('EmailToProvide');
		expect(get(p).error?.message).toBeTruthy();
		expect(sdk.requestEmailOtp).not.toHaveBeenCalled();

		await p.connect(mechanism);
		expect(get(p).step).toBe('WaitingForOTP');
		expect(sdk.requestEmailOtp).toHaveBeenCalledWith({email: mechanism.email});
	});
});
