// A hosted sign-in must not print the account to the console.
//
// The wallet host posts the signed-in account to the opener, and that account carries secrets: the
// origin signer's private key, the key set's private keys, and the data secret. The popup's message
// handler used to `console.log` the whole `MessageEvent`, on every hosted sign-in, so all of them
// were readable by anything that reads a console: browser extensions, error reporters that capture
// it, a shared screen. Nothing on the sign-in path may log them, whatever the console method.

import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {createConnection} from '../src/index.js';
import {hostedAccount} from './fixtures/current-accounts.js';

const chainInfo = {
	id: 1,
	name: 'Ethereum Mainnet',
	rpcUrls: {default: {http: ['https://eth-mainnet.example.com']}},
	nativeCurrency: {name: 'Ether', symbol: 'ETH', decimals: 18},
} as const;

const PAGE_ORIGIN = 'http://localhost:3000';
const WALLET_HOST = 'https://wallet.example.com';
const CONSOLE_METHODS = ['log', 'info', 'debug', 'warn', 'error', 'trace', 'dir'] as const;

/** Everything a logged value can show: itself, and for a `MessageEvent` the payload it carries. */
function shown(value: unknown): string {
	const parts: string[] = [];
	const add = (v: unknown) => {
		if (typeof v === 'string') {
			parts.push(v);
			return;
		}
		try {
			parts.push(JSON.stringify(v) ?? '');
		} catch {
			// Not serialisable (a window): nothing of ours is in it as text.
		}
	};
	add(value);
	if (value && typeof value === 'object' && 'data' in value) {
		add((value as {data: unknown}).data);
	}
	return parts.join('\n');
}

describe('a hosted sign-in', () => {
	let originalOpen: typeof window.open;
	let openedUrls: string[];
	let logged: unknown[];

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		(globalThis as {origin?: string}).origin = PAGE_ORIGIN;
		vi.useFakeTimers();
		originalOpen = window.open;
		openedUrls = [];
		(window as any).open = vi.fn((url: string) => {
			openedUrls.push(url);
			return {closed: false, close: () => {}} as unknown as Window;
		});
		logged = [];
		for (const method of CONSOLE_METHODS) {
			vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
				logged.push(...args);
			});
		}
	});

	afterEach(() => {
		(window as any).open = originalOpen;
		delete (globalThis as {origin?: string}).origin;
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('prints none of the account secrets to the console', async () => {
		const account = await hostedAccount(PAGE_ORIGIN);
		const secrets = [
			account.signer.privateKey,
			account.keySet.signing.privateKey,
			account.keySet.encryption.privateKey,
			account.dataSecret,
		];

		const connection = createConnection({walletHost: WALLET_HOST, chainInfo, autoConnect: false});
		const ensuring = connection.ensureConnected('SignedIn', {type: 'email', email: 'user@example.com'});
		await vi.advanceTimersByTimeAsync(50);
		const id = Number(new URL(openedUrls[openedUrls.length - 1]).searchParams.get('id'));
		window.dispatchEvent(new MessageEvent('message', {data: {id, result: account}, origin: WALLET_HOST}));
		await vi.advanceTimersByTimeAsync(200);
		const result = await ensuring;

		// The sign-in happened, with the secrets on the account, so there was something to leak.
		expect(result.step).toBe('SignedIn');
		expect(result.account.dataSecret).toBe(account.dataSecret);

		const everythingLogged = logged.map(shown).join('\n');
		for (const secret of secrets) {
			expect(secret).toMatch(/^0x[0-9a-f]{64}$/);
			expect(everythingLogged).not.toContain(secret.slice(2));
		}
	});
});
