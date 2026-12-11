// A switch the wallet ACCEPTED but never announced must still move the connection.
//
// Seen on conquest-spike-4 (a jolly-roger demo descendant on 0.24.0, MetaMask): MetaMask was on an
// unreachable custom network, the app's "Switch network required" modal asked for Sepolia, the user
// approved MetaMask's switch prompt, and the modal stayed. `switchWalletChain` recorded nothing on
// success and waited for the wallet's `chainChanged`, which never came (MetaMask's in-page session
// had failed to restore). `wallet.invalidChainId` stayed true forever, and every later "Switch
// Network" press was answered at once (the wallet was already there), so the button only flickered.
//
// The rule pinned here: after a switch (or an add) the wallet accepted, the connection asks the
// wallet which chain it is on, and records that the way `chainChanged` would. An announcement that
// arrives while that question is out is newer than its answer, and wins.

import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {createConnection, type Connection} from '../src/index.js';
import {installLockableWallet, type LockableWallet} from './fixtures/lockable-wallet.js';

const chainInfo = {
	id: 1,
	name: 'Ethereum Mainnet',
	rpcUrls: {default: {http: ['https://eth-mainnet.example.com']}},
	nativeCurrency: {name: 'Ether', symbol: 'ETH', decimals: 18},
} as const;

const PAGE_ORIGIN = 'http://localhost:3000';
/** The unreachable custom network the wallet starts on. */
const ELSEWHERE = '0x539';

describe('switchWalletChain when the wallet does not announce the switch', () => {
	let wallet: LockableWallet | undefined;

	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		(globalThis as {origin?: string}).origin = PAGE_ORIGIN;
		vi.useFakeTimers();
	});

	afterEach(() => {
		wallet?.uninstall();
		wallet = undefined;
		delete (globalThis as {origin?: string}).origin;
		vi.useRealTimers();
		vi.clearAllMocks();
	});

	async function connectedOnTheWrongChain() {
		wallet = installLockableWallet({
			uuid: 'uuid-silent-chain',
			name: 'Silent Chain Wallet',
			rdns: 'com.example.silent-chain',
			chainId: ELSEWHERE,
		});
		const connection = createConnection({chainInfo, targetStep: 'WalletConnected', autoConnect: false});
		const snapshot = () => {
			let state!: Connection<any>;
			connection.subscribe((v) => {
				state = v;
			})();
			return state as any;
		};
		const connecting = connection.connect({type: 'wallet', name: 'Silent Chain Wallet'});
		await vi.advanceTimersByTimeAsync(200);
		await connecting;
		expect(snapshot().step).toBe('WalletConnected');
		expect(snapshot().wallet.chainId).toBe('1337');
		expect(snapshot().wallet.invalidChainId).toBe(true);
		return {connection, snapshot, wallet: wallet!};
	}

	it('records the chain an accepted switch moved the wallet to, with no chainChanged', async () => {
		const {connection, snapshot, wallet} = await connectedOnTheWrongChain();
		wallet.setChainHandlers({
			switchChain: (requested) => {
				wallet.setChainIdSilently(requested);
				return null;
			},
		});

		const switching = connection.switchWalletChain();
		await vi.advanceTimersByTimeAsync(200);
		await switching;

		expect(wallet.switchChainCalls()).toEqual([{chainId: '0x1'}]);
		expect(snapshot().wallet.chainId).toBe('1');
		expect(snapshot().wallet.invalidChainId).toBe(false);
		expect(snapshot().wallet.switchingChain).toBe(false);
		expect(snapshot().error).toBeUndefined();
	});

	it('recovers on the next press when the wallet was already there (the flicker)', async () => {
		// The wallet moved without telling anyone; the switch is answered at once, changing nothing.
		const {connection, snapshot, wallet} = await connectedOnTheWrongChain();
		wallet.setChainIdSilently('0x1');
		wallet.setChainHandlers({switchChain: () => null});

		const switching = connection.switchWalletChain();
		await vi.advanceTimersByTimeAsync(200);
		await switching;

		expect(snapshot().wallet.chainId).toBe('1');
		expect(snapshot().wallet.invalidChainId).toBe(false);
	});

	it('records the chain an accepted add moved the wallet to, with no chainChanged', async () => {
		const {connection, snapshot, wallet} = await connectedOnTheWrongChain();
		wallet.setChainHandlers({
			switchChain: () => {
				throw Object.assign(new Error('Unrecognized chain ID'), {code: 4902});
			},
			addChain: (params) => {
				wallet.setChainIdSilently(params.chainId);
				return null;
			},
		});

		const switching = connection.switchWalletChain();
		await vi.advanceTimersByTimeAsync(200);
		await switching;

		expect(wallet.addChainCalls()).toHaveLength(1);
		expect(snapshot().wallet.chainId).toBe('1');
		expect(snapshot().wallet.invalidChainId).toBe(false);
		expect(snapshot().wallet.switchingChain).toBe(false);
		expect(snapshot().error).toBeUndefined();
	});

	it('lets a chainChanged that arrives while the chain is being read win over the answer', async () => {
		const {connection, snapshot, wallet} = await connectedOnTheWrongChain();
		let release: (() => void) | undefined;
		wallet.setChainHandlers({
			switchChain: (requested) => {
				wallet.setChainIdSilently(requested);
				// The read that follows is held, and the wallet announces another chain meanwhile.
				release = wallet.holdNext('eth_chainId');
				return null;
			},
		});

		const switching = connection.switchWalletChain();
		await vi.advanceTimersByTimeAsync(50);
		// Still asking, so the read really is the one being held.
		expect(snapshot().wallet.switchingChain).toBe('switchingChain');
		wallet.announceChain('0x5');
		release?.();
		await vi.advanceTimersByTimeAsync(200);
		await switching;

		expect(snapshot().wallet.chainId).toBe('5');
		expect(snapshot().wallet.invalidChainId).toBe(true);
		expect(snapshot().wallet.switchingChain).toBe(false);
	});

	it('does not fail the switch when the wallet cannot say which chain it is on', async () => {
		const {connection, snapshot, wallet} = await connectedOnTheWrongChain();
		wallet.setChainHandlers({
			switchChain: () => {
				wallet.setChainIdFailure(true);
				return null;
			},
		});

		const switching = connection.switchWalletChain();
		await vi.advanceTimersByTimeAsync(200);
		await switching;

		expect(snapshot().wallet.switchingChain).toBe(false);
		expect(snapshot().error).toBeUndefined();
	});
});
