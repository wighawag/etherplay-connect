// The MetaMask #47773 workaround in `switchWalletChain`, against a wallet double that behaves the
// way MetaMask 13.55+ was measured to (https://github.com/MetaMask/metamask-extension/issues/47773):
// after a CONNECTED site adds a network, the site's account is missing from that network's scope,
// so `eth_sendTransaction` answers 4100 at once, while `eth_accounts` still lists the account. A
// new `wallet_requestPermissions` for `eth_accounts` repairs it.
//
// The real extension is exercised in `tests/metamask-e2e`; this file pins the decisions around it
// that a real MetaMask cannot show: that no other wallet is ever probed, that a fixed MetaMask is
// left alone, which prompt is published while the user is asked, and what a refusal does.

import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {createConnection, type Connection} from '../src/index.js';

const chainInfo = {
	id: 1,
	name: 'Ethereum Mainnet',
	rpcUrls: {default: {http: ['https://eth-mainnet.example.com']}},
	nativeCurrency: {name: 'Ether', symbol: 'ETH', decimals: 18},
} as const;

/** A chain the wallet does not know yet: switching to it fails with 4902, so it gets ADDED. */
const DEV_CHAIN = {
	id: 31337001,
	name: 'Dev',
	rpcUrls: {default: {http: ['http://127.0.0.1:8600']}},
	nativeCurrency: {name: 'Ether', symbol: 'ETH', decimals: 18},
} as const;

const ACCOUNT = '0x1111111111111111111111111111111111111111';
const PAGE_ORIGIN = 'http://localhost:3000';

type Options = {
	rdns?: string;
	name?: string;
	/** Does adding a chain lose the site's account on it, as MetaMask 13.55+ does? */
	losesAccountsOnAdd?: boolean;
	/** How the wallet answers `wallet_requestPermissions`. */
	grant?: () => unknown;
	/** Announce over EIP-6963 (default), or only be `window.ethereum`. */
	windowEthereumOnly?: boolean;
	isMetaMaskFlag?: boolean;
};

function installWallet(options: Options = {}) {
	const info = {
		uuid: 'uuid-47773',
		name: options.name ?? 'MetaMask',
		icon: '',
		rdns: options.rdns ?? 'io.metamask',
	};
	let chainId = '0x1';
	const scopesWithAccount = new Set<string>(['0x1']);
	const calls: {method: string; params?: any[]}[] = [];
	const listeners = new Map<string, Set<(v: any) => void>>();
	const emit = (event: string, payload: any) => {
		for (const handler of listeners.get(event) ?? []) handler(payload);
	};
	let whileGranting: (() => void) | undefined;
	let duringProbe: (() => void) | undefined;

	const provider = {
		isMetaMask: options.isMetaMaskFlag,
		request: async ({method, params}: {method: string; params?: any[]}) => {
			calls.push({method, params});
			switch (method) {
				case 'eth_chainId':
					return chainId;
				case 'eth_accounts':
				case 'eth_requestAccounts':
					return [ACCOUNT];
				case 'wallet_switchEthereumChain': {
					const requested = params?.[0]?.chainId;
					if (requested !== '0x1' && !knownChains.has(requested)) {
						throw Object.assign(new Error('Unrecognized chain ID'), {code: 4902});
					}
					chainId = requested;
					emit('chainChanged', chainId);
					return null;
				}
				case 'wallet_addEthereumChain': {
					const added = params?.[0]?.chainId;
					knownChains.add(added);
					if (!options.losesAccountsOnAdd) scopesWithAccount.add(added);
					chainId = added;
					emit('chainChanged', chainId);
					return null;
				}
				case 'wallet_requestPermissions': {
					whileGranting?.();
					if (options.grant) {
						const answer = options.grant();
						if (answer instanceof Error || (answer as any)?.code) throw answer;
					}
					scopesWithAccount.add(chainId);
					return [{parentCapability: 'eth_accounts'}];
				}
				case 'eth_sendTransaction': {
					duringProbe?.();
					if (!scopesWithAccount.has(chainId)) {
						throw Object.assign(new Error('The requested account and/or method has not been authorized by the user.'), {
							code: 4100,
						});
					}
					// Only the probe ever reaches this double: its `to` is not an address.
					throw Object.assign(new Error('Invalid "to" address.'), {code: -32602});
				}
				default:
					throw new Error(`unexpected method ${method}`);
			}
		},
		on: (event: string, handler: (v: any) => void) => {
			const set = listeners.get(event) ?? new Set();
			set.add(handler);
			listeners.set(event, set);
		},
		removeListener: (event: string, handler: (v: any) => void) => {
			listeners.get(event)?.delete(handler);
		},
	};
	const knownChains = new Set<string>();

	const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {detail: {info, provider}}));
	if (options.windowEthereumOnly) {
		(window as any).ethereum = provider;
	} else {
		window.addEventListener('eip6963:requestProvider', announce);
	}

	return {
		calls: (method: string) => calls.filter((c) => c.method === method),
		set whileGranting(hook: (() => void) | undefined) {
			whileGranting = hook;
		},
		set duringProbe(hook: (() => void) | undefined) {
			duringProbe = hook;
		},
		uninstall: () => {
			window.removeEventListener('eip6963:requestProvider', announce);
			delete (window as any).ethereum;
		},
	};
}

describe('switchWalletChain and MetaMask #47773', () => {
	let wallet: ReturnType<typeof installWallet> | undefined;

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
	});

	async function connected(options: Options) {
		wallet = installWallet(options);
		const connection = createConnection({chainInfo, targetStep: 'WalletConnected', autoConnect: false});
		const snapshot = () => {
			let state!: Connection<any>;
			connection.subscribe((v) => {
				state = v;
			})();
			return state as any;
		};
		// Discovery first: a bare `window.ethereum` is only taken once EIP-6963 has had 100 ms to answer.
		await vi.advanceTimersByTimeAsync(200);
		const connecting = connection.connect({type: 'wallet', name: options.name ?? 'MetaMask'});
		await vi.advanceTimersByTimeAsync(200);
		await connecting;
		expect(snapshot().step, JSON.stringify(snapshot().error)).toBe('WalletConnected');
		const switchTo = async () => {
			const switching = connection.switchWalletChain(DEV_CHAIN);
			// Observed now, so a rejection is never unhandled while the timers run.
			const settled = switching.then(
				() => ({ok: true as const}),
				(error: unknown) => ({ok: false as const, error}),
			);
			await vi.advanceTimersByTimeAsync(200);
			const outcome = await settled;
			if (!outcome.ok) throw outcome.error;
		};
		return {connection, snapshot, wallet: wallet!, switchTo};
	}

	it('re-grants the account, publishing grantingAccounts while MetaMask asks, when the add lost it', async () => {
		const {snapshot, wallet, switchTo} = await connected({losesAccountsOnAdd: true});
		let during: string | false | undefined;
		wallet.whileGranting = () => {
			during = snapshot().wallet?.switchingChain;
		};

		await switchTo();

		expect(wallet.calls('wallet_addEthereumChain')).toHaveLength(1);
		// The probe: a transaction that cannot be sent, from the connection's account.
		expect(wallet.calls('eth_sendTransaction')).toEqual([
			{method: 'eth_sendTransaction', params: [{from: ACCOUNT, to: '0x1234'}]},
		]);
		expect(wallet.calls('wallet_requestPermissions')).toEqual([
			{method: 'wallet_requestPermissions', params: [{eth_accounts: {}}]},
		]);
		expect(during).toBe('grantingAccounts');
		expect(snapshot().wallet.switchingChain).toBe(false);
		expect(snapshot().error).toBeUndefined();
	});

	it('leaves a MetaMask that kept the account alone: probed, never asked again', async () => {
		// What the workaround does once MetaMask is fixed: nothing the user can see.
		const {snapshot, wallet, switchTo} = await connected({losesAccountsOnAdd: false});
		await switchTo();
		expect(wallet.calls('eth_sendTransaction')).toHaveLength(1);
		expect(wallet.calls('wallet_requestPermissions')).toHaveLength(0);
		expect(snapshot().error).toBeUndefined();
	});

	it('never probes a wallet that is not MetaMask, even one that loses the account the same way', async () => {
		const {wallet, switchTo} = await connected({
			losesAccountsOnAdd: true,
			rdns: 'io.rabby',
			name: 'Rabby',
			isMetaMaskFlag: true,
		});
		await switchTo();
		expect(wallet.calls('wallet_addEthereumChain')).toHaveLength(1);
		expect(wallet.calls('eth_sendTransaction')).toHaveLength(0);
		expect(wallet.calls('wallet_requestPermissions')).toHaveLength(0);
	});

	it('never probes a bare window.ethereum, even one that says isMetaMask', async () => {
		// Many wallets set `isMetaMask`, and the bare `window.ethereum` path is mostly mobile in-app
		// browsers. A wallet that does not refuse the probe's invalid `to` first would show a
		// transaction screen nobody announced, so only an EIP-6963 MetaMask is probed.
		const {wallet, switchTo} = await connected({
			losesAccountsOnAdd: true,
			windowEthereumOnly: true,
			isMetaMaskFlag: true,
		});
		await switchTo();
		expect(wallet.calls('wallet_addEthereumChain')).toHaveLength(1);
		expect(wallet.calls('eth_sendTransaction')).toHaveLength(0);
		expect(wallet.calls('wallet_requestPermissions')).toHaveLength(0);
	});

	it('probes MetaMask Flask too, and no MetaMask build nobody measured', async () => {
		const flask = await connected({losesAccountsOnAdd: true, rdns: 'io.metamask.flask'});
		await flask.switchTo();
		expect(flask.wallet.calls('wallet_requestPermissions')).toHaveLength(1);
		flask.wallet.uninstall();

		const other = await connected({losesAccountsOnAdd: true, rdns: 'io.metamask.mobile'});
		await other.switchTo();
		expect(other.wallet.calls('eth_sendTransaction')).toHaveLength(0);
	});

	it('does not ask the user if they disconnected while the probe was out', async () => {
		const {connection, snapshot, wallet, switchTo} = await connected({losesAccountsOnAdd: true});
		wallet.duringProbe = () => connection.disconnect();
		await switchTo();
		expect(wallet.calls('eth_sendTransaction')).toHaveLength(1);
		expect(wallet.calls('wallet_requestPermissions')).toHaveLength(0);
		expect(snapshot().wallet).toBeUndefined();
	});

	it('does not probe after a plain switch: only an ADD loses the account', async () => {
		const {connection, wallet} = await connected({losesAccountsOnAdd: true});
		const switching = connection.switchWalletChain(chainInfo);
		await vi.advanceTimersByTimeAsync(200);
		await switching;
		expect(wallet.calls('wallet_switchEthereumChain')).toHaveLength(1);
		expect(wallet.calls('eth_sendTransaction')).toHaveLength(0);
	});

	it('a refused re-grant is a refusal like the others: no error, and the wallet stays on the added chain', async () => {
		const {snapshot, wallet, switchTo} = await connected({
			losesAccountsOnAdd: true,
			grant: () => Object.assign(new Error('User rejected the request.'), {code: 4001}),
		});
		await expect(switchTo()).resolves.toBeUndefined();
		expect(wallet.calls('wallet_requestPermissions')).toHaveLength(1);
		expect(snapshot().wallet.switchingChain).toBe(false);
		expect(snapshot().wallet.chainId).toBe(String(DEV_CHAIN.id));
		expect(snapshot().error).toBeUndefined();
	});

	it('a re-grant that FAILS is reported, and says it was about the account, not the add', async () => {
		const failure = Object.assign(new Error('internal'), {code: -32603});
		const {snapshot, switchTo} = await connected({losesAccountsOnAdd: true, grant: () => failure});
		await expect(switchTo()).rejects.toBe(failure);
		expect(snapshot().wallet.switchingChain).toBe(false);
		expect(snapshot().error?.message).toMatch(/account/);
		expect(snapshot().error?.cause).toBe(failure);
	});
});
