// `rememberSignedInAccounts`: switching back, within the same tab, to an account signed in earlier
// does not ask the wallet to sign again.
//
// The sign-in derives the account's signer and data secret from a wallet signature. Without the
// setting (and before it existed), signing in again as an account within a tab always asks the
// wallet, after a Cancel or an account switch alike: a stored sign-in is only read back on load.
// With it, the connection keeps the accounts of this tab IN MEMORY (never in storage), keeps them
// across a Cancel and a switch, and forgets one on an explicit `disconnect()`. Coming back to a
// remembered account lands on `SignedIn` directly: no signature, and no `WalletConnected` stop for
// the app's "confirm sign in" screen, since there is nothing left to confirm.

import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import type {
	WalletConnector,
	WalletHandle,
	WalletProvider,
	AlwaysOnProviderWrapper,
	AccountGenerator,
} from '@etherplay/wallet-connector';
import {createConnection, type ChainInfo} from '../src/index.js';

type MockUnderlyingProvider = {request: ReturnType<typeof vi.fn>};

const ALICE = `0xa11ce${'0'.repeat(30)}01` as `0x${string}`;
const BOB = `0xb0b${'0'.repeat(32)}02` as `0x${string}`;
const CAROL = `0xca401${'0'.repeat(30)}03` as `0x${string}`;
const KEY_ACCOUNT = '__origin_account';

function signatureOf(address: string): `0x${string}` {
	return `0x${address.slice(2, 10).padEnd(64, 'c')}` as `0x${string}`;
}

function createMockWalletProvider(accounts: `0x${string}`[]): WalletProvider<MockUnderlyingProvider> {
	return {
		underlyingProvider: {request: vi.fn()},
		signMessage: vi.fn(async (_msg: string, address: `0x${string}`) => signatureOf(address)),
		getChainId: vi.fn().mockResolvedValue('0x1'),
		requestAccounts: vi.fn().mockResolvedValue(accounts),
		getAccounts: vi.fn().mockResolvedValue(accounts),
		listenForAccountsChanged: vi.fn(),
		stopListenForAccountsChanged: vi.fn(),
		listenForChainChanged: vi.fn(),
		stopListenForChainChanged: vi.fn(),
		switchChain: vi.fn().mockResolvedValue(null),
		addChain: vi.fn().mockResolvedValue(null),
	};
}

function createMockAccountGenerator(): AccountGenerator {
	return {
		type: 'ethereum',
		fromMnemonicToAccount: vi.fn(() => ({
			address: '0xoriginaddress' as `0x${string}`,
			publicKey: '0xpublickey' as `0x${string}`,
			privateKey: `0x${'0a'.repeat(32)}` as `0x${string}`,
		})),
		signTextMessage: vi.fn().mockResolvedValue('0xsig' as `0x${string}`),
	};
}

function createMockWalletConnector(
	walletHandles: WalletHandle<MockUnderlyingProvider>[],
): WalletConnector<MockUnderlyingProvider> {
	const alwaysOnProvider: AlwaysOnProviderWrapper<MockUnderlyingProvider> = {
		chainId: '1',
		provider: {request: vi.fn()},
		setWalletProvider: vi.fn(),
		setWalletStatus: vi.fn(),
		onRequest: vi.fn(() => () => {}),
		getPendingRequests: vi.fn(() => []),
		signMessage: vi.fn(async () => '0x' as `0x${string}`),
	};
	return {
		fetchWallets: vi.fn((callback) => {
			for (const handle of walletHandles) {
				callback(handle);
			}
		}),
		createAlwaysOnProvider: vi.fn(() => alwaysOnProvider),
		accountGenerator: createMockAccountGenerator(),
	};
}

const chainInfo: ChainInfo<MockUnderlyingProvider> = {
	id: 1,
	name: 'Ethereum Mainnet',
	rpcUrls: {default: {http: ['https://eth-mainnet.example.com']}},
	nativeCurrency: {name: 'Ether', symbol: 'ETH', decimals: 18},
};

/** A wallet holding Alice and Bob, and a connection that stops on WalletConnected for the app's confirm screen. */
function setup(
	rememberSignedInAccounts?: boolean,
	extra?: {
		requestSignatureAutomaticallyIfPossible?: boolean;
		autoConnect?: boolean;
		useCurrentAccount?: 'always';
		hosted?: boolean;
	},
) {
	const provider = createMockWalletProvider([ALICE, BOB]);
	const handle: WalletHandle<MockUnderlyingProvider> = {
		info: {uuid: 'uuid-wallet', name: 'Wallet', icon: '', rdns: 'com.mock.wallet'},
		walletProvider: provider,
	};
	const connection = createConnection({
		walletHost: 'https://wallet.example.com',
		...(extra?.hosted ? {} : {walletOnly: true as const}),
		signingOrigin: 'https://app.example.com',
		chainInfo,
		walletConnector: createMockWalletConnector([handle]),
		autoConnect: extra?.autoConnect ?? false,
		...(extra?.useCurrentAccount ? {useCurrentAccount: extra.useCurrentAccount} : {}),
		requestSignatureAutomaticallyIfPossible: extra?.requestSignatureAutomaticallyIfPossible ?? false,
		...(rememberSignedInAccounts === undefined ? {} : {rememberSignedInAccounts}),
	});
	const signatures = provider.signMessage as ReturnType<typeof vi.fn>;
	/** The wallet announcing that the user moved to `accounts[0]`. */
	const announce = (accounts: `0x${string}`[]) => {
		const calls = (provider.listenForAccountsChanged as ReturnType<typeof vi.fn>).mock.calls;
		const listener = calls[calls.length - 1][0] as (accounts: `0x${string}`[]) => void;
		listener(accounts);
	};
	return {connection, signatures, announce, provider};
}

type Connection = ReturnType<typeof setup>['connection'];

function stateOf(connection: Connection) {
	let state!: Parameters<Parameters<Connection['subscribe']>[0]>[0];
	connection.subscribe((value) => {
		state = value;
	})();
	return state;
}

type ConnectOptions = Parameters<Connection['connect']>[1];

/** Connect the wallet as `address`, as the app's connect button does, and return where it lands. */
async function connectAs(
	connection: Connection,
	address: `0x${string}`,
	// `'none'` for a connect given no options at all, which the connection reads as "store".
	options: ConnectOptions | 'none' = {doNotStoreLocally: true},
) {
	const connecting = connection.connect(
		{type: 'wallet', name: 'Wallet', address},
		options === 'none' ? undefined : options,
	);
	await vi.advanceTimersByTimeAsync(100);
	await connecting;
	return stateOf(connection);
}

/** The app's confirm screen: press "sign in". */
async function signIn(connection: Connection, options?: {doNotStoreLocally?: boolean}) {
	const signing = connection.requestSignature(options);
	await vi.advanceTimersByTimeAsync(100);
	await signing;
	const state = stateOf(connection);
	expect(state.step).toBe('SignedIn');
	return state.step === 'SignedIn' ? state.account : undefined;
}

/** Connect as `address` and sign in with a signature, the first time round. */
async function firstSignIn(connection: Connection, address: `0x${string}`, options?: ConnectOptions) {
	expect((await connectAs(connection, address, options)).step).toBe('WalletConnected');
	return signIn(connection);
}

function accountOf(connection: Connection) {
	const state = stateOf(connection);
	return state.step === 'SignedIn' ? state.account : undefined;
}

function hasNoKeyMaterial(storage: Storage) {
	for (let i = 0; i < storage.length; i++) {
		expect(storage.getItem(storage.key(i)!)).not.toContain('0a'.repeat(32));
	}
}

beforeEach(() => {
	localStorage.clear();
	sessionStorage.clear();
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe('rememberSignedInAccounts: true', () => {
	it('connecting as Alice again after a Cancel lands on SignedIn, with no signature and no confirm stop', async () => {
		const {connection, signatures} = setup(true);
		const first = await firstSignIn(connection, ALICE);
		expect(signatures).toHaveBeenCalledTimes(1);

		connection.cancel();
		expect(stateOf(connection).step).toBe('Idle');

		const steps: string[] = [];
		const unsubscribe = connection.subscribe((state) => steps.push(state.step));
		const again = await connectAs(connection, ALICE);
		unsubscribe();
		expect(again.step).toBe('SignedIn');
		expect(signatures).toHaveBeenCalledTimes(1);
		expect(accountOf(connection)).toEqual(first);
		expect(accountOf(connection)?.dataSecret).toBe(first?.dataSecret);
		// The same road a sign-in takes, minus the prompt: never resting on WalletConnected.
		expect(steps).not.toContain('WaitingForSignature');
		expect(steps[steps.length - 1]).toBe('SignedIn');
	});

	it('follows the wallet back to Alice after switching to Bob, without the app doing anything', async () => {
		const {connection, signatures, announce} = setup(true);
		const alice = await firstSignIn(connection, ALICE);

		// The user switches the wallet to Bob, who is not remembered: the app is told, and adopts him.
		announce([BOB, ALICE]);
		expect(stateOf(connection).step).toBe('SignedIn');
		expect(stateOf(connection).wallet?.accountChanged).toBe(BOB);
		connection.connectToAddress(BOB);
		await vi.advanceTimersByTimeAsync(100);
		expect(stateOf(connection).step).toBe('WalletConnected');
		const bob = await signIn(connection);
		expect(bob?.address).toBe(BOB);
		expect(signatures).toHaveBeenCalledTimes(2);

		// Back to Alice in the wallet: signed in as her again, no prompt, no confirm screen.
		announce([ALICE, BOB]);
		await vi.advanceTimersByTimeAsync(100);
		expect(stateOf(connection).step).toBe('SignedIn');
		expect(accountOf(connection)).toEqual(alice);
		expect(stateOf(connection).wallet?.accountChanged).toBeUndefined();
		expect(signatures).toHaveBeenCalledTimes(2);

		// And to Bob again, now remembered too.
		announce([BOB, ALICE]);
		await vi.advanceTimersByTimeAsync(100);
		expect(accountOf(connection)).toEqual(bob);
		expect(signatures).toHaveBeenCalledTimes(2);
	});

	it('follows from the confirm screen of an account not signed in yet', async () => {
		const {connection, signatures, announce} = setup(true);
		const alice = await firstSignIn(connection, ALICE);
		connection.cancel();
		expect((await connectAs(connection, BOB)).step).toBe('WalletConnected');

		announce([ALICE, BOB]);
		await vi.advanceTimersByTimeAsync(100);
		expect(accountOf(connection)).toEqual(alice);
		expect(signatures).toHaveBeenCalledTimes(1);
	});

	it('does not follow to an account it does not remember', async () => {
		const {connection, signatures, announce} = setup(true);
		await firstSignIn(connection, ALICE);
		announce([BOB, ALICE]);
		await vi.advanceTimersByTimeAsync(100);
		expect(stateOf(connection).step).toBe('SignedIn');
		expect(accountOf(connection)?.address).toBe(ALICE);
		expect(stateOf(connection).wallet?.accountChanged).toBe(BOB);
		expect(signatures).toHaveBeenCalledTimes(1);
	});

	it('the app adopting a remembered account (connectToAddress) lands on SignedIn', async () => {
		const {connection, signatures} = setup(true);
		const alice = await firstSignIn(connection, ALICE);
		connection.cancel();
		expect((await connectAs(connection, BOB)).step).toBe('WalletConnected');

		connection.connectToAddress(ALICE);
		await vi.advanceTimersByTimeAsync(100);
		expect(accountOf(connection)).toEqual(alice);
		expect(signatures).toHaveBeenCalledTimes(1);
	});

	it('skips the confirm stop even when connect asks for confirmation before a signature', async () => {
		const {connection, signatures} = setup(true);
		await firstSignIn(connection, ALICE);
		connection.cancel();

		const state = await connectAs(connection, ALICE, {
			doNotStoreLocally: true,
			requireUserConfirmationBeforeSignatureRequest: true,
		});
		expect(state.step).toBe('SignedIn');
		expect(signatures).toHaveBeenCalledTimes(1);
	});

	it('restores through connect when it signs in right away', async () => {
		const {connection, signatures} = setup(true, {requestSignatureAutomaticallyIfPossible: true});
		expect((await connectAs(connection, ALICE)).step).toBe('SignedIn');
		connection.cancel();
		expect((await connectAs(connection, ALICE)).step).toBe('SignedIn');
		expect(signatures).toHaveBeenCalledTimes(1);
	});

	it("restores through ensureConnected('SignedIn'), which answers with the remembered account", async () => {
		const {connection, signatures} = setup(true);
		const alice = await firstSignIn(connection, ALICE);
		connection.cancel();

		const ensuring = connection.ensureConnected(
			'SignedIn',
			{type: 'wallet', name: 'Wallet', address: ALICE},
			{doNotStoreLocally: true},
		);
		await vi.advanceTimersByTimeAsync(100);
		const connected = await ensuring;
		expect(connected.step).toBe('SignedIn');
		expect(connected.step === 'SignedIn' ? connected.account : undefined).toEqual(alice);
		expect(signatures).toHaveBeenCalledTimes(1);
	});

	it('supersedes a signature prompt still out when the wallet moves to a remembered account', async () => {
		const {connection, signatures, announce} = setup(true);
		const alice = await firstSignIn(connection, ALICE);
		connection.cancel();
		expect((await connectAs(connection, BOB)).step).toBe('WalletConnected');

		// Signing in as Bob, and the user leaves the prompt open...
		let answer: ((signature: `0x${string}`) => void) | undefined;
		signatures.mockImplementationOnce(() => new Promise<`0x${string}`>((resolve) => (answer = resolve)));
		const pending = connection.requestSignature();
		await vi.advanceTimersByTimeAsync(0);
		expect(stateOf(connection).step).toBe('WaitingForSignature');
		expect(answer).toBeDefined();

		// ...and moves the wallet to Alice instead.
		announce([ALICE, BOB]);
		await vi.advanceTimersByTimeAsync(100);
		await pending;
		expect(accountOf(connection)).toEqual(alice);

		// The superseded prompt answering late changes nothing.
		answer!(signatureOf(BOB));
		await vi.advanceTimersByTimeAsync(0);
		expect(accountOf(connection)).toEqual(alice);
		expect(signatures).toHaveBeenCalledTimes(2);
	});

	it('asks again after disconnect()', async () => {
		const {connection, signatures} = setup(true);
		await firstSignIn(connection, ALICE);

		connection.disconnect();

		expect((await connectAs(connection, ALICE)).step).toBe('WalletConnected');
		await signIn(connection);
		expect(signatures).toHaveBeenCalledTimes(2);
	});

	it('disconnect() forgets the account it disconnects, not the others', async () => {
		const {connection, signatures} = setup(true);
		await firstSignIn(connection, ALICE);
		connection.cancel();
		await firstSignIn(connection, BOB);
		expect(signatures).toHaveBeenCalledTimes(2);

		connection.disconnect();

		expect((await connectAs(connection, ALICE)).step).toBe('SignedIn');
		connection.cancel();
		expect((await connectAs(connection, BOB)).step).toBe('WalletConnected');
		await signIn(connection);
		expect(signatures).toHaveBeenCalledTimes(3);
	});

	it('writes nothing to storage, restoring or following, when the sign-ins are not to be stored', async () => {
		const {connection, announce} = setup(true);
		await firstSignIn(connection, ALICE);
		connection.cancel();
		await firstSignIn(connection, BOB);
		announce([ALICE, BOB]);
		await vi.advanceTimersByTimeAsync(100);
		expect(accountOf(connection)?.address).toBe(ALICE);
		connection.cancel();
		expect((await connectAs(connection, BOB)).step).toBe('SignedIn');

		expect(localStorage.getItem(KEY_ACCOUNT)).toBeNull();
		expect(sessionStorage.getItem(KEY_ACCOUNT)).toBeNull();
		hasNoKeyMaterial(localStorage);
		hasNoKeyMaterial(sessionStorage);
	});

	it('stores a restored account when the connect asks for it, as a real sign-in would', async () => {
		const {connection, signatures} = setup(true);
		await firstSignIn(connection, ALICE);
		connection.cancel();

		expect((await connectAs(connection, ALICE, {doNotStoreLocally: false})).step).toBe('SignedIn');
		expect(signatures).toHaveBeenCalledTimes(1);
		expect(JSON.parse(localStorage.getItem(KEY_ACCOUNT) ?? 'null')).toMatchObject({address: ALICE});
	});

	it('remembers an account restored from storage on load', async () => {
		const storing = setup(false);
		await firstSignIn(storing.connection, ALICE, {doNotStoreLocally: false});
		expect(localStorage.getItem(KEY_ACCOUNT)).not.toBeNull();

		const reloaded = setup(true, {autoConnect: true});
		await vi.advanceTimersByTimeAsync(100);
		expect(stateOf(reloaded.connection).step).toBe('SignedIn');
		reloaded.connection.cancel();

		expect((await connectAs(reloaded.connection, ALICE)).step).toBe('SignedIn');
		expect(reloaded.signatures).not.toHaveBeenCalled();
	});

	it('is per connection: another connection in the same tab still asks', async () => {
		const first = setup(true);
		await firstSignIn(first.connection, ALICE);

		const second = setup(true);
		await firstSignIn(second.connection, ALICE);
		expect(second.signatures).toHaveBeenCalledTimes(1);
	});
});

describe('rememberSignedInAccounts: true, and the confirm screen chose not to store', () => {
	// The documented way for a confirm screen to decide storage is `requestSignature({doNotStoreLocally})`,
	// while the connect before it said nothing (and so, for the connection, "store").
	async function signInUnstored(connection: Connection, address: `0x${string}`) {
		expect((await connectAs(connection, address, 'none')).step).toBe('WalletConnected');
		await signIn(connection, {doNotStoreLocally: true});
		expect(localStorage.getItem(KEY_ACCOUNT)).toBeNull();
	}

	it('a connect() with no options restoring Alice stores nothing', async () => {
		const {connection} = setup(true);
		await signInUnstored(connection, ALICE);
		connection.cancel();
		expect((await connectAs(connection, ALICE, 'none')).step).toBe('SignedIn');
		expect(localStorage.getItem(KEY_ACCOUNT)).toBeNull();
		expect(sessionStorage.getItem(KEY_ACCOUNT)).toBeNull();
	});

	it('connectToAddress restoring Alice stores nothing', async () => {
		const {connection} = setup(true);
		await signInUnstored(connection, ALICE);
		connection.cancel();
		expect((await connectAs(connection, BOB, 'none')).step).toBe('WalletConnected');
		connection.connectToAddress(ALICE);
		await vi.advanceTimersByTimeAsync(100);
		expect(accountOf(connection)?.address).toBe(ALICE);
		expect(localStorage.getItem(KEY_ACCOUNT)).toBeNull();
	});

	it('following the wallet back to Alice stores nothing', async () => {
		const {connection, announce} = setup(true);
		await signInUnstored(connection, ALICE);
		connection.cancel();
		await signInUnstored(connection, BOB);
		announce([ALICE, BOB]);
		await vi.advanceTimersByTimeAsync(100);
		expect(accountOf(connection)?.address).toBe(ALICE);
		expect(localStorage.getItem(KEY_ACCOUNT)).toBeNull();
		hasNoKeyMaterial(localStorage);
		hasNoKeyMaterial(sessionStorage);
	});

	it('a sign-in that was stored is stored again when restored with no choice made', async () => {
		const {connection} = setup(true);
		expect((await connectAs(connection, ALICE, 'none')).step).toBe('WalletConnected');
		await signIn(connection, {doNotStoreLocally: false});
		connection.cancel();
		localStorage.clear();
		sessionStorage.clear();
		expect((await connectAs(connection, ALICE, 'none')).step).toBe('SignedIn');
		expect(JSON.parse(localStorage.getItem(KEY_ACCOUNT) ?? 'null')).toMatchObject({address: ALICE});
	});

	it('a connect that explicitly says not to store wins over a stored original sign-in, whoever asks first', async () => {
		const {connection} = setup(true);
		expect((await connectAs(connection, ALICE, 'none')).step).toBe('WalletConnected');
		await signIn(connection, {doNotStoreLocally: false});
		connection.cancel();
		localStorage.clear();
		sessionStorage.clear();

		// The app's subscriber asks for the signature, with no options, as soon as it sees WalletConnected.
		const unsubscribe = connection.subscribe((state) => {
			if (state.step === 'WalletConnected') {
				connection.requestSignature().catch(() => {});
			}
		});
		const state = await connectAs(connection, ALICE, {doNotStoreLocally: true});
		unsubscribe();
		expect(state.step).toBe('SignedIn');
		expect(localStorage.getItem(KEY_ACCOUNT)).toBeNull();
		expect(sessionStorage.getItem(KEY_ACCOUNT)).toBeNull();
	});

	it('an account restored from storage on load counts as stored', async () => {
		const storing = setup(false);
		await firstSignIn(storing.connection, ALICE, {doNotStoreLocally: false});

		const reloaded = setup(true, {autoConnect: true});
		await vi.advanceTimersByTimeAsync(100);
		expect(stateOf(reloaded.connection).step).toBe('SignedIn');
		reloaded.connection.cancel();
		// Bob is signed in and stored, replacing Alice in storage...
		expect((await connectAs(reloaded.connection, BOB, 'none')).step).toBe('WalletConnected');
		await signIn(reloaded.connection);
		expect(JSON.parse(localStorage.getItem(KEY_ACCOUNT) ?? 'null')).toMatchObject({address: BOB});
		// ...and coming back to Alice stores her again, as signing her in again would have.
		reloaded.announce([ALICE, BOB]);
		await vi.advanceTimersByTimeAsync(100);
		expect(accountOf(reloaded.connection)?.address).toBe(ALICE);
		expect(JSON.parse(localStorage.getItem(KEY_ACCOUNT) ?? 'null')).toMatchObject({address: ALICE});
		expect(reloaded.signatures).toHaveBeenCalledTimes(1);
	});
});

describe('rememberSignedInAccounts: true, around the edges', () => {
	it('an app calling requestSignature() as soon as it sees WalletConnected is not turned into a failure', async () => {
		const {connection} = setup(true, {requestSignatureAutomaticallyIfPossible: true});
		await connectAs(connection, ALICE);
		connection.cancel();

		const unsubscribe = connection.subscribe((state) => {
			if (state.step === 'WalletConnected') {
				connection.requestSignature().catch(() => {});
			}
		});
		const state = await connectAs(connection, ALICE);
		unsubscribe();
		expect(state.step).toBe('SignedIn');
		expect(state.error).toBeUndefined();
		expect(state.wallet?.status).toBe('connected');
	});

	it('a follow that finds the wallet moved on again goes to its current account, not to a picker', async () => {
		const {connection, announce, provider} = setup(true);
		await firstSignIn(connection, ALICE);
		connection.cancel();
		await firstSignIn(connection, BOB);

		// Announced Alice, but by the time the follow reads the accounts the wallet is on Carol.
		(provider.getAccounts as ReturnType<typeof vi.fn>).mockResolvedValueOnce([CAROL, BOB]);
		announce([ALICE, BOB]);
		await vi.advanceTimersByTimeAsync(100);
		const state = stateOf(connection);
		expect(state.step).toBe('WalletConnected');
		expect(state.step === 'WalletConnected' ? state.mechanism.address : undefined).toBe(CAROL);
	});

	it('does not follow while an ensureConnected is waiting for another account (addressUnavailable)', async () => {
		const {connection, announce, provider} = setup(true);
		await firstSignIn(connection, ALICE);
		connection.cancel();

		// The app wants Carol, whom the wallet does not hold: it rests on the wallet's current account, Bob.
		(provider.getAccounts as ReturnType<typeof vi.fn>).mockResolvedValueOnce([BOB, ALICE]);
		const ensuring = connection
			.ensureConnected('SignedIn', {type: 'wallet', name: 'Wallet', address: CAROL}, {doNotStoreLocally: true})
			.catch(() => undefined);
		await vi.advanceTimersByTimeAsync(100);
		const resting = stateOf(connection);
		expect(resting.addressUnavailable?.requested).toBe(CAROL);
		expect(resting.step === 'WalletConnected' ? resting.mechanism.address : undefined).toBe(BOB);

		// The user moves to Alice, who is remembered: still the app's question to answer, not followed.
		// (Followed, it would sign in as Alice, and the waiting ensureConnected would pull it back.)
		const steps: string[] = [];
		const unsubscribe = connection.subscribe((state) => steps.push(state.step));
		announce([ALICE, BOB]);
		await vi.advanceTimersByTimeAsync(100);
		unsubscribe();
		expect(steps).not.toContain('SignedIn');
		expect(steps).not.toContain('WaitingForWalletConnection');
		expect(stateOf(connection).addressUnavailable?.requested).toBe(CAROL);
		connection.acknowledgeAddressUnavailable();
		await ensuring;
	});

	it('works alongside useCurrentAccount', async () => {
		const {connection, signatures, announce} = setup(true, {useCurrentAccount: 'always'});
		const alice = await firstSignIn(connection, ALICE);
		announce([BOB, ALICE]);
		await vi.advanceTimersByTimeAsync(100);
		expect(stateOf(connection).step).toBe('WalletConnected');
		await signIn(connection);
		announce([ALICE, BOB]);
		await vi.advanceTimersByTimeAsync(100);
		expect(accountOf(connection)).toEqual(alice);
		expect(signatures).toHaveBeenCalledTimes(2);
	});

	it('works on a connection with hosted mechanisms too, for its wallet sign-ins', async () => {
		const {connection, signatures} = setup(true, {hosted: true});
		await firstSignIn(connection, ALICE);
		connection.cancel();
		expect((await connectAs(connection, ALICE)).step).toBe('SignedIn');
		expect(signatures).toHaveBeenCalledTimes(1);
	});
});

describe('rememberSignedInAccounts off (the default)', () => {
	for (const [label, setting] of [
		['not given', undefined],
		['false', false],
	] as const) {
		it(`stops on WalletConnected and asks for the signature again after a Cancel when ${label}`, async () => {
			const {connection, signatures} = setup(setting);
			await firstSignIn(connection, ALICE);
			connection.cancel();

			await firstSignIn(connection, ALICE);
			expect(signatures).toHaveBeenCalledTimes(2);
		});
	}

	it('does not follow the wallet back, and asks for the signature again', async () => {
		const {connection, signatures, announce} = setup();
		await firstSignIn(connection, ALICE);
		announce([BOB, ALICE]);
		connection.connectToAddress(BOB);
		await vi.advanceTimersByTimeAsync(100);
		await signIn(connection);
		announce([ALICE, BOB]);
		await vi.advanceTimersByTimeAsync(100);
		expect(stateOf(connection).wallet?.accountChanged).toBe(ALICE);
		expect(accountOf(connection)?.address).toBe(BOB);
		connection.connectToAddress(ALICE);
		await vi.advanceTimersByTimeAsync(100);
		expect(stateOf(connection).step).toBe('WalletConnected');
		await signIn(connection);
		expect(signatures).toHaveBeenCalledTimes(3);
	});
});
