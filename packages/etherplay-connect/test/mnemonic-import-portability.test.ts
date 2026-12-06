// A hosted account is a BIP-39 mnemonic so that its user can import it into a wallet (MetaMask) and
// keep everything. This pins what "everything" means at an origin: the wallet path, fed by a wallet
// holding the hosted account's key, signs in to the SAME origin signer, the SAME key set and the SAME
// data secret (so the same keys for the account's data, and the same data) as the wallet host derives
// for that account.
//
// Both sides are real: the hosted account is what `deriveOriginAccount` returns (the wallet host's
// own derivation), and the wallet answers `personal_sign` with a genuine EIP-191 signature by the
// hosted account's key (index 0 of its mnemonic, the account a wallet shows first on import). Any
// change that makes the two paths derive differently, for instance deriving the key set from
// something only one of them has, fails here.

import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {createConnection, type Connection, type UnderlyingEthereumProvider} from '../src/index.js';
import {hostedAccount, signAsHostedAccount} from './fixtures/current-accounts.js';

const PAGE_ORIGIN = 'http://localhost:3000';

const chainInfo = {
	id: 1,
	name: 'Ethereum Mainnet',
	rpcUrls: {default: {http: ['https://eth-mainnet.example.com']}},
	nativeCurrency: {name: 'Ether', symbol: 'ETH', decimals: 18},
} as const;

/** An EIP-6963 wallet holding the hosted account's key: what the user has after importing the mnemonic. */
function installWalletHoldingHostedAccount(address: `0x${string}`) {
	const provider = {
		request: async ({method, params}: {method: string; params?: any[]}) => {
			switch (method) {
				case 'eth_chainId':
					return '0x1';
				case 'eth_accounts':
				case 'eth_requestAccounts':
					return [address];
				case 'personal_sign': {
					// `personal_sign` carries the message as hex of its UTF-8 bytes.
					const hex: string = params?.[0];
					const message = new TextDecoder().decode(
						Uint8Array.from(hex.slice(2).match(/../g) ?? [], (byte) => parseInt(byte, 16)),
					);
					return signAsHostedAccount(message, 0);
				}
				default:
					throw new Error(`unexpected method ${method}`);
			}
		},
		on: () => {},
		removeListener: () => {},
	};
	const info = {uuid: 'uuid-imported-wallet', name: 'Imported Wallet', icon: '', rdns: 'com.example.imported'};
	const onRequest = () => {
		window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {detail: {info, provider}}));
	};
	window.addEventListener('eip6963:requestProvider', onRequest);
	return () => window.removeEventListener('eip6963:requestProvider', onRequest);
}

function currentState(store: {
	subscribe: (run: (v: Connection<UnderlyingEthereumProvider>) => void) => () => void;
}): Connection<UnderlyingEthereumProvider> {
	let value!: Connection<UnderlyingEthereumProvider>;
	store.subscribe((v) => {
		value = v;
	})();
	return value;
}

let uninstall: (() => void) | undefined;

beforeEach(() => {
	localStorage.clear();
	sessionStorage.clear();
	(globalThis as {origin?: string}).origin = PAGE_ORIGIN;
	vi.useFakeTimers();
});

afterEach(() => {
	uninstall?.();
	uninstall = undefined;
	delete (globalThis as {origin?: string}).origin;
	vi.useRealTimers();
});

describe('a hosted account imported into a wallet', () => {
	it('signs in through the wallet to the same origin signer, the same key set and the same data secret', async () => {
		const hosted = await hostedAccount(PAGE_ORIGIN);
		uninstall = installWalletHoldingHostedAccount(hosted.address);

		const connection = createConnection({targetStep: 'SignedIn', walletOnly: true, chainInfo, autoConnect: false});
		const connecting = connection.connect({type: 'wallet'});
		await vi.advanceTimersByTimeAsync(200);
		await connecting;
		const signing = connection.requestSignature();
		await vi.advanceTimersByTimeAsync(200);
		await signing;

		const state = currentState(connection);
		if (state.step !== 'SignedIn') {
			throw new Error(`expected SignedIn, got ${state.step}`);
		}
		expect(state.account.address.toLowerCase()).toBe(hosted.address.toLowerCase());
		expect(state.account.signer.address).toBe(hosted.signer.address);
		expect(state.account.signer.privateKey).toBe(hosted.signer.privateKey);
		expect(state.account.keySet).toEqual(hosted.keySet);
		// The data secret too, from the same origin entropy on both paths: an app derives the keys that
		// own and encrypt the account's data from it, so a different one would be an empty account.
		expect(hosted.dataSecret).toMatch(/^0x[0-9a-f]{64}$/);
		expect(state.account.dataSecret).toBe(hosted.dataSecret);
		// ...and it is what gets stored, for the next page load.
		expect(JSON.parse(localStorage.getItem('__origin_account')!).dataSecret).toBe(hosted.dataSecret);
	});
});
