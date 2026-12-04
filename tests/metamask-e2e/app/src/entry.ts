// The page a test drives: ONE connection, created from the query string so that a reload creates
// the same one again (which is how auto-connect is exercised), and a handful of helpers on
// `window.__ep` for the test to call through `page.evaluate`. Everything the library does with the
// wallet goes through the library's own surface; nothing here talks to `window.ethereum` directly.
import {createConnection, type BasicChainInfo} from '@etherplay/connect';

const query = new URLSearchParams(location.search);
const chainId = Number(query.get('chainId'));
const rpc = query.get('rpc') ?? '';
const target = (query.get('target') ?? 'WalletConnected') as 'WalletConnected' | 'SignedIn';

const chainInfo = {
	id: chainId,
	name: query.get('chainName') ?? `Dev ${chainId}`,
	rpcUrls: {default: {http: [rpc]}},
	nativeCurrency: {name: 'Ether', symbol: 'ETH', decimals: 18},
} as const;

const connection =
	target === 'SignedIn'
		? createConnection({chainInfo, walletOnly: true, targetStep: 'SignedIn'})
		: createConnection({chainInfo, targetStep: 'WalletConnected'});

function snapshot(): any {
	let state: any;
	connection.subscribe((v) => (state = v))();
	return state;
}

/** A plain, JSON-safe view of the state, what the test asserts on. */
function view() {
	const s = snapshot();
	return {
		step: s.step as string,
		account: (s.account?.address ?? s.wallet?.accounts?.[0]) as string | undefined,
		walletStatus: s.wallet?.status as string | undefined,
		walletChainId: s.wallet?.chainId as string | undefined,
		invalidChainId: s.wallet?.invalidChainId as boolean | undefined,
		switchingChain: s.wallet?.switchingChain as string | false | undefined,
		error: s.error ? {message: String(s.error.message), reason: s.error.reason, code: s.error.cause?.code} : undefined,
		walletNames: (s.wallets ?? []).map((w: any) => w.info.name) as string[],
	};
}

/** Settle any promise into something `page.evaluate` can return. */
async function outcome<T>(p: Promise<T>): Promise<{ok: true; value: T} | {ok: false; code?: number; message: string}> {
	try {
		return {ok: true, value: await p};
	} catch (e: any) {
		return {ok: false, code: e?.code, message: String(e?.message ?? e).slice(0, 500)};
	}
}

const ep = {
	chainInfo,
	view,
	connect: () => outcome(connection.connect({type: 'wallet', name: 'MetaMask'})),
	ensureConnected: () => outcome((connection.ensureConnected as any)().then(() => view())),
	switchWalletChain: (other?: BasicChainInfo) => outcome(connection.switchWalletChain(other)),
	disconnect: () => connection.disconnect(),
	/** A 1 wei self-transfer through the connection's provider, the road every app send takes. */
	send: () => {
		const from = view().account as `0x${string}`;
		return outcome(
			connection.provider.request({
				method: 'eth_sendTransaction',
				params: [{from, to: from, value: '0x1'}],
			} as any) as Promise<string>,
		);
	},
	requestSignature: () => outcome(connection.requestSignature()),
};

declare global {
	interface Window {
		__ep: typeof ep;
	}
}
window.__ep = ep;
// The same helpers as buttons, for a human running it with their own MetaMask (see the README).
const out = document.getElementById('out')!;
out.textContent = `ready: chain ${chainInfo.id} at ${rpc}, target ${target}`;
const stateView = document.getElementById('state')!;
const resultView = document.getElementById('result')!;
connection.subscribe(() => {
	stateView.textContent = JSON.stringify(view(), null, 2);
});
for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-action]'))) {
	button.addEventListener('click', async () => {
		const action = button.dataset.action as keyof typeof ep;
		resultView.textContent = `${action}: waiting...`;
		const answer = await (ep[action] as () => unknown)();
		resultView.textContent = `${action}: ${JSON.stringify(answer ?? 'done', null, 2)}`;
	});
}
