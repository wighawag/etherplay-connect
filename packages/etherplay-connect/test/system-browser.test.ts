// A packaged app signs in through the user's own browser: no opener, no popup handle, and answers
// arrive as ciphertext from a loopback endpoint any program on the device can write to. What is
// pinned here is that only the real answer to THIS attempt settles it, and that it always settles.

import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {
	bufToB64,
	deriveAesKey,
	exportPublicKeyB64,
	generateEcdhKeyPair,
	importPublicKeyB64,
} from '@etherplay/connect-core';
import {createSystemBrowserLauncher} from '../src/system-browser.js';
import {createConnection, type Connection} from '../src/index.js';
import {hostedAccount} from './fixtures/current-accounts.js';

const chainInfo = {
	id: 1,
	name: 'Ethereum Mainnet',
	rpcUrls: {default: {http: ['https://eth-mainnet.example.com']}},
	nativeCurrency: {name: 'Ether', symbol: 'ETH', decimals: 18},
} as const;

const PAGE_ORIGIN = 'http://127.0.0.1:18987';

function fakeBrowser(open?: (url: string) => Promise<void>) {
	const listeners = new Set<(message: unknown) => void>();
	const opened: URL[] = [];
	return {
		opened,
		listeners,
		browser: {
			open: vi.fn(open ?? (async (url: string) => void opened.push(new URL(url)))),
			onReturn(listener: (message: unknown) => void) {
				listeners.add(listener);
				return () => listeners.delete(listener);
			},
		},
		deliver(message: unknown) {
			for (const listener of [...listeners]) listener(message);
		},
	};
}

/** What the wallet host does with its answer. */
async function answerAs(publicKeyB64: string, id: string, payload: unknown) {
	const host = await generateEcdhKeyPair();
	const key = await deriveAesKey(host.privateKey, await importPublicKeyB64(publicKeyB64), ['encrypt']);
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const data = await crypto.subtle.encrypt(
		{name: 'AES-GCM', iv},
		key,
		new TextEncoder().encode(JSON.stringify(payload)),
	);
	return {
		type: 'domain-redirect-result',
		id,
		iv: bufToB64(iv),
		encryptedResult: bufToB64(data),
		ephemeralPublicKey: await exportPublicKeyB64(host.publicKey),
	};
}

describe('signing in through the system browser', () => {
	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		(globalThis as {origin?: string}).origin = PAGE_ORIGIN;
	});
	afterEach(() => {
		delete (globalThis as {origin?: string}).origin;
	});

	async function launch(fake = fakeBrowser()) {
		const keys = await generateEcdhKeyPair();
		const publicKey = await exportPublicKeyB64(keys.publicKey);
		const launcher = createSystemBrowserLauncher<{address: string}, string>(fake.browser, 'attempt');
		const popup = launcher.launchPopup('https://wallet.example.com/login/?type=email', {
			decryptKeyPair: keys,
			context: 'context',
		});
		popup.catch(() => {});
		await vi.waitFor(() => expect(fake.browser.open).toHaveBeenCalled());
		return {fake, publicKey, launcher, keys, popup, id: fake.opened[0]?.searchParams.get('id') as string};
	}

	it('resolves with the answer to this attempt', async () => {
		const {fake, publicKey, popup, id} = await launch();
		expect(fake.opened[0].searchParams.get('origin')).toBe(PAGE_ORIGIN);
		expect(fake.opened[0].searchParams.get('system-browser')).toBe('loopback');
		fake.deliver(await answerAs(publicKey, id, {result: {address: '0x1'}}));
		await expect(popup).resolves.toEqual({address: '0x1'});
		expect(fake.listeners.size).toBe(0);
	});

	it('ignores forged answers and still takes the real one', async () => {
		const {fake, publicKey, popup, id} = await launch();
		const strangersKey = await exportPublicKeyB64((await generateEcdhKeyPair()).publicKey);
		fake.deliver(await answerAs(strangersKey, id, {result: {address: '0xbad'}}));
		fake.deliver(await answerAs(publicKey, 'another attempt', {result: {address: '0xbad'}}));
		fake.deliver({type: 'domain-redirect-result', id, ephemeralPublicKey: 'garbage'});
		fake.deliver('garbage');
		await new Promise((r) => setTimeout(r, 20));
		fake.deliver(await answerAs(publicKey, id, {result: {address: '0x1'}}));
		await expect(popup).resolves.toEqual({address: '0x1'});
	});

	it('rejects with the refusal the host sent', async () => {
		const {fake, publicKey, popup, id} = await launch();
		fake.deliver(await answerAs(publicKey, id, {error: {type: 'permission-denied', message: 'no'}}));
		await expect(popup).rejects.toMatchObject({type: 'permission-denied'});
	});

	it('rejects when the browser cannot be opened', async () => {
		const {popup} = await launch(fakeBrowser(() => Promise.reject(new Error('none installed'))));
		await expect(popup).rejects.toMatchObject({type: 'system-browser-unavailable'});
	});

	it('a second attempt settles the first', async () => {
		const {launcher, keys, popup} = await launch();
		launcher
			.launchPopup('https://wallet.example.com/login/', {decryptKeyPair: keys, context: 'context'})
			.catch(() => {});
		await expect(popup).rejects.toMatchObject({message: 'popup replaced'});
	});

	it('app link: asks as the website, and takes the answer from the address the app was opened with', async () => {
		for (const [before, after] of [
			['?system-browser=app-link#', ''],
			['?', '#Intent'],
		]) {
			const fake = fakeBrowser();
			(fake.browser as any).returnOrigin = 'https://game.example';
			const {publicKey, popup, id} = await launch(fake);
			expect(fake.opened[0].searchParams.get('origin')).toBe('https://game.example');
			expect(fake.opened[0].searchParams.get('system-browser')).toBe('app-link');
			const a = await answerAs(publicKey, id, {result: {address: '0x1'}});
			const params = new URLSearchParams({data: a.encryptedResult, iv: a.iv, pubKey: a.ephemeralPublicKey, id});
			fake.deliver({type: 'app-link', url: 'https://game.example/_etherplay_accounts.html'});
			fake.deliver({type: 'app-link', url: 'nonsense'});
			const url = `https://game.example/_etherplay_accounts.html${before}${params}${after === '#Intent' ? '' : after}`;
			fake.deliver({type: 'app-link', url});
			await expect(popup).resolves.toEqual({address: '0x1'});
		}
	});

	it('an answer finds its attempt after a restart, once', async () => {
		const {publicKey, id} = await launch();
		const restarted = fakeBrowser();
		const onAnswer = vi.fn();
		createSystemBrowserLauncher(restarted.browser, 'attempt').resume(onAnswer);
		const strangersKey = await exportPublicKeyB64((await generateEcdhKeyPair()).publicKey);
		restarted.deliver(await answerAs(strangersKey, id, {result: {address: '0xbad'}}));
		const answer = await answerAs(publicKey, id, {result: {address: '0x1'}});
		restarted.deliver(answer);
		restarted.deliver(answer);
		await vi.waitFor(() => expect(onAnswer).toHaveBeenCalledWith({address: '0x1'}, 'context', expect.any(Function)));
		expect(onAnswer).toHaveBeenCalledTimes(1);
		expect(localStorage.getItem('attempt')).toBeNull();
		expect(restarted.listeners.size).toBe(0);
	});

	it('nothing is resumed once the attempt was cancelled, replaced or is too old', async () => {
		const first = await launch();
		first.popup.cancel();
		expect(localStorage.getItem('attempt')).toBeNull();

		const {publicKey, id} = await launch();
		const restarted = fakeBrowser();
		const onAnswer = vi.fn();
		const launcher = createSystemBrowserLauncher(restarted.browser, 'attempt');
		launcher.resume(onAnswer);
		launcher
			.launchPopup('https://wallet.example.com/', {decryptKeyPair: await generateEcdhKeyPair(), context: ''})
			.catch(() => {});
		await vi.waitFor(() => expect(restarted.opened.length).toBe(1));
		restarted.deliver(await answerAs(publicKey, id, {result: {address: '0x1'}}));
		await new Promise((r) => setTimeout(r, 20));
		expect(onAnswer).not.toHaveBeenCalled();

		const attempt = JSON.parse(localStorage.getItem('attempt')!);
		localStorage.setItem('attempt', JSON.stringify({...attempt, at: Date.now() - 61 * 60 * 1000}));
		const later = fakeBrowser();
		createSystemBrowserLauncher(later.browser, 'attempt').resume(onAnswer);
		expect(later.listeners.size).toBe(0);
		expect(localStorage.getItem('attempt')).toBeNull();
	});

	it('connection: opens no popup, asks for the website account, and cancel settles connect()', async () => {
		const popupOpen = vi.spyOn(window, 'open');
		const fake = fakeBrowser();
		const connection = createConnection({
			walletHost: 'https://wallet.example.com',
			chainInfo,
			autoConnect: false,
			signingOrigin: 'https://game.example',
			systemBrowser: fake.browser,
		});
		let state!: Connection<any>;
		connection.subscribe((v) => (state = v));
		const connecting = connection.connect({type: 'mnemonic', mnemonic: undefined, index: undefined} as any);
		await vi.waitFor(() => expect(fake.opened.length).toBe(1));
		expect(popupOpen).not.toHaveBeenCalled();
		expect(fake.opened[0].searchParams.get('signingOrigin')).toBe('https://game.example');
		expect(fake.opened[0].searchParams.get('domain-redirect-public-key')).toBeTruthy();
		// The very page that was opened, for a "copy the link" button, and only while it is waited for.
		await vi.waitFor(() => expect(state).toMatchObject({step: 'PopupLaunched', popupClosed: false}));
		expect((state as {signInUrl?: string}).signInUrl).toBe(fake.opened[0].toString());
		connection.cancel();
		await connecting;
		expect(state.step).toBe('Idle');
		expect('signInUrl' in state).toBe(false);
		expect(fake.listeners.size).toBe(0);
	});

	describe('connection: an answer that arrives after a restart', () => {
		const settings = {walletHost: 'https://wallet.example.com', chainInfo, targetStep: 'SignedIn'} as const;
		const email = {type: 'email', email: undefined, mode: 'otp'} as const;

		/** An app killed while its user was in the browser, started again. */
		async function restarted() {
			const before = fakeBrowser();
			createConnection({...settings, autoConnect: false, systemBrowser: before.browser}).connect(email);
			await vi.waitFor(() => expect(before.opened.length).toBe(1));
			const {searchParams} = before.opened[0];
			const answer = await answerAs(searchParams.get('domain-redirect-public-key')!, searchParams.get('id')!, {
				result: await hostedAccount(PAGE_ORIGIN),
			});
			const fake = fakeBrowser();
			const connection = createConnection({...settings, systemBrowser: fake.browser});
			let state!: Connection<any>;
			connection.subscribe((v) => (state = v));
			return {fake, connection, answer, now: () => state};
		}

		it('signs in, and is stored like any other', async () => {
			const {fake, answer, now} = await restarted();
			fake.deliver(answer);
			await vi.waitFor(() => expect(now()).toMatchObject({step: 'SignedIn', mechanism: {type: 'email'}}));
			expect(localStorage.getItem('__origin_account')).toBeTruthy();
			expect(localStorage.getItem('__system_browser_attempt')).toBeNull();
		});

		it('replaces an account that was only restored from storage', async () => {
			const old = {...(await hostedAccount(PAGE_ORIGIN)), mechanismUsed: {type: 'mnemonic'}, savedDelegations: []};
			localStorage.setItem('__origin_account', JSON.stringify(old));
			sessionStorage.setItem('__origin_account', JSON.stringify(old));
			const {fake, answer, now} = await restarted();
			await vi.waitFor(() => expect(now()).toMatchObject({step: 'SignedIn', mechanism: {type: 'mnemonic'}}));
			fake.deliver(answer);
			await vi.waitFor(() => expect(now()).toMatchObject({step: 'SignedIn', mechanism: {type: 'email'}}));
		});

		it('ends the picker, which decided nothing', async () => {
			const {fake, connection, answer, now} = await restarted();
			await connection.connect();
			expect(now().step).toBe('MechanismToChoose');
			fake.deliver(answer);
			await vi.waitFor(() => expect(now().step).toBe('SignedIn'));
		});

		for (const [what, act] of [
			['disconnected', (c: any) => c.disconnect()],
			['cancelled', (c: any) => c.cancel()],
			['chose a wallet', (c: any) => void c.connect({type: 'wallet', name: 'none'}).catch(() => {})],
		] as const) {
			it(`signs nobody in once the user ${what}, before it or while it is checked`, async () => {
				for (const deliverFirst of [false, true]) {
					localStorage.clear();
					sessionStorage.clear();
					const {fake, connection, answer, now} = await restarted();
					if (deliverFirst) {
						fake.deliver(answer);
					}
					act(connection);
					fake.deliver(answer);
					await new Promise((r) => setTimeout(r, 50));
					expect(now().step).not.toBe('SignedIn');
					expect(localStorage.getItem('__system_browser_attempt')).toBeNull();
					expect(fake.listeners.size).toBe(0);
				}
			});
		}
	});

	it('connection: storage that throws does not stop it from being made', () => {
		const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		try {
			createSystemBrowserLauncher(fakeBrowser().browser, 'attempt').resume(() => {});
		} finally {
			get.mockRestore();
			remove.mockRestore();
		}
	});

	it('connection: each attempt has its own link, there before the browser has opened', async () => {
		const opened: string[] = [];
		const fake = fakeBrowser((url) => {
			opened.push(url);
			return new Promise(() => {});
		});
		const connection = createConnection({
			walletHost: 'https://wallet.example.com',
			chainInfo,
			autoConnect: false,
			systemBrowser: fake.browser,
		});
		let state!: Connection<any>;
		connection.subscribe((v) => (state = v));
		const links: (string | undefined)[] = [];
		for (const n of [1, 2]) {
			const connecting = connection.connect({type: 'email', email: undefined, mode: 'otp'});
			await vi.waitFor(() => expect(opened.length).toBe(n));
			links.push((state as {signInUrl?: string}).signInUrl);
			connection.cancel();
			await connecting;
		}
		expect(links).toEqual(opened);
		expect(links[0]).not.toBe(links[1]);
	});
});
