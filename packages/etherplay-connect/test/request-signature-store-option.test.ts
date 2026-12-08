// `requestSignature(options)` decides, for THAT sign-in, whether the origin account is stored.
//
// Before it took options, whether a wallet sign-in was stored was decided by whichever
// `connect()` or `ensureConnected()` call ran LAST (a module-level flag, `false` until the
// first one). An app that asks the user at the signature step ("do not ask again on this
// device") had no way to honour the answer: the confirm screen calls `requestSignature()`, and
// after a reload that auto-connected to the last wallet, nothing had set the flag at all.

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

const ACCOUNT = `0x05624ada${'0'.repeat(28)}37b8` as `0x${string}`;
const SIGNATURE = `0x${'ab'.repeat(32)}` as `0x${string}`;
const KEY_ACCOUNT = '__origin_account';

function createMockWalletProvider(accounts: `0x${string}`[]): WalletProvider<MockUnderlyingProvider> {
	return {
		underlyingProvider: {request: vi.fn()},
		signMessage: vi.fn().mockResolvedValue(SIGNATURE),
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

function createMockWalletHandle(name: string, accounts: `0x${string}`[]): WalletHandle<MockUnderlyingProvider> {
	return {
		info: {uuid: `uuid-${name}`, name, icon: '', rdns: `com.mock.${name.toLowerCase()}`},
		walletProvider: createMockWalletProvider(accounts),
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

/** Signs in only when asked: the app's confirm screen calls `requestSignature()`. */
function createSignInConnection() {
	return createConnection({
		walletHost: 'https://wallet.example.com',
		walletOnly: true,
		signingOrigin: 'https://app.example.com',
		chainInfo,
		walletConnector: createMockWalletConnector([createMockWalletHandle('Wallet', [ACCOUNT])]),
		autoConnect: false,
		requestSignatureAutomaticallyIfPossible: false,
	});
}

function stepOf(connection: ReturnType<typeof createSignInConnection>): string {
	let step = '';
	connection.subscribe((state) => {
		step = state.step;
	})();
	return step;
}

async function connectWallet(
	connection: ReturnType<typeof createSignInConnection>,
	options?: {doNotStoreLocally?: boolean},
) {
	const connecting = connection.connect({type: 'wallet'}, options);
	await vi.advanceTimersByTimeAsync(100);
	await connecting;
	expect(stepOf(connection)).toBe('WalletConnected');
}

async function signIn(connection: ReturnType<typeof createSignInConnection>, options?: {doNotStoreLocally?: boolean}) {
	const signing = connection.requestSignature(options);
	await vi.advanceTimersByTimeAsync(100);
	await signing;
	expect(stepOf(connection)).toBe('SignedIn');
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

describe('requestSignature(options)', () => {
	it('stores nothing when the sign-in says doNotStoreLocally, whatever connect said', async () => {
		const connection = createSignInConnection();
		await connectWallet(connection);
		await signIn(connection, {doNotStoreLocally: true});

		expect(localStorage.getItem(KEY_ACCOUNT)).toBeNull();
		expect(sessionStorage.getItem(KEY_ACCOUNT)).toBeNull();
	});

	it('stores the account when the sign-in asks for it, though connect said not to', async () => {
		const connection = createSignInConnection();
		await connectWallet(connection, {doNotStoreLocally: true});
		await signIn(connection, {doNotStoreLocally: false});

		expect(JSON.parse(localStorage.getItem(KEY_ACCOUNT) ?? 'null')).toMatchObject({address: ACCOUNT});
		expect(JSON.parse(sessionStorage.getItem(KEY_ACCOUNT) ?? 'null')).toMatchObject({address: ACCOUNT});
	});

	it('without options, keeps what the connect that reached WalletConnected said', async () => {
		const stored = createSignInConnection();
		await connectWallet(stored);
		await signIn(stored);
		expect(localStorage.getItem(KEY_ACCOUNT)).not.toBeNull();

		localStorage.clear();
		sessionStorage.clear();

		const unstored = createSignInConnection();
		await connectWallet(unstored, {doNotStoreLocally: true});
		await signIn(unstored);
		expect(localStorage.getItem(KEY_ACCOUNT)).toBeNull();
	});
});

describe('a sign-in that fails', () => {
	it("leaves the next sign-in to the connect's choice, not to its own", async () => {
		const handle = createMockWalletHandle('Wallet', [ACCOUNT]);
		const connection = createConnection({
			walletHost: 'https://wallet.example.com',
			walletOnly: true,
			signingOrigin: 'https://app.example.com',
			chainInfo,
			walletConnector: createMockWalletConnector([handle]),
			autoConnect: false,
			requestSignatureAutomaticallyIfPossible: false,
		});
		await connectWallet(connection);
		(handle.walletProvider.signMessage as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
			Object.assign(new Error('User rejected'), {code: 4001}),
		);
		const refused = connection.requestSignature({doNotStoreLocally: true}).catch(() => {});
		await vi.advanceTimersByTimeAsync(100);
		await refused;
		expect(stepOf(connection)).toBe('WalletConnected');

		await signIn(connection);
		expect(localStorage.getItem(KEY_ACCOUNT)).not.toBeNull();
	});
});

describe('ensureConnected(SignedIn) from WalletConnected', () => {
	// It asks for the signature itself (`requestSignatureRightAway`) without a connect, so its own
	// `doNotStoreLocally` must reach that sign-in, as it would through a connect.
	it('stores nothing when it says doNotStoreLocally, though the connect said to store', async () => {
		const connection = createSignInConnection();
		await connectWallet(connection);
		const ensuring = connection.ensureConnected('SignedIn', undefined, {
			requestSignatureRightAway: true,
			doNotStoreLocally: true,
		});
		await vi.advanceTimersByTimeAsync(100);
		await ensuring;
		expect(stepOf(connection)).toBe('SignedIn');
		expect(localStorage.getItem(KEY_ACCOUNT)).toBeNull();
	});

	it('stores the account when it says doNotStoreLocally: false, though the connect said not to store', async () => {
		const connection = createSignInConnection();
		await connectWallet(connection, {doNotStoreLocally: true});
		const ensuring = connection.ensureConnected('SignedIn', undefined, {
			requestSignatureRightAway: true,
			doNotStoreLocally: false,
		});
		await vi.advanceTimersByTimeAsync(100);
		await ensuring;
		expect(localStorage.getItem(KEY_ACCOUNT)).not.toBeNull();
	});
});
