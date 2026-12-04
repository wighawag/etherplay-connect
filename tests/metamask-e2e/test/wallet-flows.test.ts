// @etherplay/connect's wallet road, against a REAL MetaMask (13.56.0 by default, see
// `src/metamask.ts`) and a local anvil node with a chain id of its own per test.
//
// Every test here drives the library's own surface (`connect`, `switchWalletChain`,
// `requestSignature`, `connection.provider`) and answers MetaMask's popups the way a user would.
// What each popup SAID is asserted too, where it matters: "add a network" and "switch network" are
// different questions, and a test that only counted clicks could not tell them apart.

import {describe, it, expect, beforeAll, afterAll, afterEach} from 'vitest';
import {serveApp, startRun, type Run} from '../src/harness.js';
import {withWallet, waitForPendingPopup, TEST_ACCOUNT} from '../src/metamask.js';
import {receiptOf, startAnvil} from '../src/anvil.js';
import type {StaticServer} from '../src/static-server.js';

let server: StaticServer;
let run: Run | undefined;

beforeAll(async () => {
	server = await serveApp();
});
afterAll(async () => {
	await server?.close();
});
afterEach(async () => {
	await run?.close();
	run = undefined;
});

const ACCOUNT = TEST_ACCOUNT.toLowerCase();

const view = (r: Run) => r.page.evaluate(() => window.__ep.view());

/** Connect, confirming MetaMask's connect screen. */
async function connect(r: Run) {
	const {result, popups} = await withWallet(
		r.metamask.context,
		r.page.evaluate(() => window.__ep.connect()),
	);
	expect(result.ok, JSON.stringify(result)).toBe(true);
	expect(popups).toHaveLength(1);
	expect(popups[0]).toMatch(/connect/i);
	return popups;
}

/** The user adds the run's chain in MetaMask's own UI (not through the site), then returns to the app. */
async function userAddsNetwork(r: Run) {
	await r.metamask.wallet.addNetwork({
		networkName: `Dev ${r.anvil.chainId}`,
		rpc: r.anvil.url,
		chainId: r.anvil.chainId,
		symbol: 'ETH',
	});
	await r.page.bringToFront();
}

/** A 1 wei self-transfer through `connection.provider`, confirmed in MetaMask, mined on the node. */
async function sendAndMine(r: Run) {
	const {result, popups} = await withWallet(
		r.metamask.context,
		r.page.evaluate(() => window.__ep.send()),
	);
	expect(result, 'the send').toMatchObject({ok: true});
	expect(popups.length).toBeGreaterThanOrEqual(1);
	const hash = (result as {value: string}).value;
	const receipt = await receiptOf(r.anvil.url, hash);
	expect(receipt?.status).toBe('0x1');
	expect(receipt?.from.toLowerCase()).toBe(ACCOUNT);
	return hash;
}

describe('connect', () => {
	it('discovers MetaMask and connects to its account after the connect prompt', async () => {
		run = await startRun(server);
		expect((await view(run)).walletNames).toContain('MetaMask');
		expect((await view(run)).step).not.toBe('WalletConnected');

		await connect(run);

		const state = await view(run);
		expect(state.step).toBe('WalletConnected');
		expect(state.account?.toLowerCase()).toBe(ACCOUNT);
		expect(state.walletStatus).toBe('connected');
		// MetaMask starts on mainnet, the connection is about the dev chain.
		expect(state.walletChainId).toBe('1');
		expect(state.invalidChainId).toBe(true);
	});

	it('a refused connect prompt leaves the connection unconnected, with no account', async () => {
		run = await startRun(server);
		const {result, popups} = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.connect()),
			'reject',
		);
		expect(popups).toHaveLength(1);
		const state = await view(run);
		expect(state.step).not.toBe('WalletConnected');
		expect(state.account).toBeUndefined();
		// A refusal is an answer, not a failure of `connect`: it resolves, and the reason says who said no.
		expect(result).toEqual({ok: true});
		expect(state.error).toMatchObject({reason: 'wallet-rejected', code: 4001});
	});

	it('a reload restores the connection without a prompt', async () => {
		run = await startRun(server);
		await connect(run);
		await run.open();
		await run.page.waitForFunction(() => window.__ep.view().step === 'WalletConnected', undefined, {timeout: 30_000});
		expect(await waitForPendingPopup(run.metamask.context, 3_000)).toBeUndefined();
		expect((await view(run)).account?.toLowerCase()).toBe(ACCOUNT);
	});
});

describe('switchWalletChain', () => {
	it('a chain MetaMask knew before the site connected: no add prompt, and sends work', async () => {
		run = await startRun(server);
		const {anvil, metamask} = run;
		// Known BEFORE the site connects, which is the shape #47773 does not affect: the connect grants
		// the site its account on every network MetaMask has at that moment.
		await userAddsNetwork(run);
		await connect(run);

		const {result, popups} = await withWallet(
			metamask.context,
			run.page.evaluate(() => window.__ep.switchWalletChain()),
		);
		expect(result).toEqual({ok: true});
		for (const popup of popups) expect(popup).not.toMatch(/additional network details|connect this website/i);

		await run.page.waitForFunction(() => window.__ep.view().invalidChainId === false, undefined, {timeout: 15_000});
		const state = await view(run);
		expect(state.walletChainId).toBe(String(anvil.chainId));
		expect(state.switchingChain).toBe(false);
		expect(state.error).toBeUndefined();

		await sendAndMine(run);
	});

	it('adds a chain MetaMask has never seen, switches to it, and can SEND on it (MetaMask #47773)', async () => {
		// THE REGRESSION. Since MetaMask 13.55.0 a network a connected site adds with
		// `wallet_addEthereumChain` gets no accounts on its CAIP-25 scope, so every send on it is
		// refused at once with 4100 and no prompt:
		// https://github.com/MetaMask/metamask-extension/issues/47773
		// A dev chain with a fresh id is exactly such a network on every fresh start.
		run = await startRun(server);
		await connect(run);

		const {result, popups} = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.switchWalletChain()),
		);
		expect(result).toEqual({ok: true});
		expect(popups[0]).toMatch(new RegExp(`Add Dev ${run.anvil.chainId}`));
		// The library's workaround: MetaMask's connect screen once more, after the add, so the new
		// network gets the site's account. It goes away when MetaMask is fixed (the probe then finds
		// the account and nothing is asked), and so does this line.
		expect(popups.at(-1)).toMatch(/connect this website/i);

		await run.page.waitForFunction(() => window.__ep.view().invalidChainId === false, undefined, {timeout: 15_000});
		const state = await view(run);
		expect(state.walletChainId).toBe(String(run.anvil.chainId));
		expect(state.switchingChain).toBe(false);
		expect(state.error).toBeUndefined();

		await sendAndMine(run);
	});

	it('a refused re-grant after the add is a refusal: no error, the chain stays, and sends are refused (4100)', async () => {
		// The workaround asks; the user may say no. Then MetaMask #47773 is back in force, which is
		// what this pins: nothing breaks in the library, and the app's sends fail the way they did
		// before the workaround existed.
		run = await startRun(server);
		await connect(run);
		const {result, popups} = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.switchWalletChain()),
			(screen) => (/connect this website/i.test(screen) ? 'reject' : 'confirm'),
		);
		expect(result).toEqual({ok: true});
		expect(popups.at(-1)).toMatch(/connect this website/i);
		await run.page.waitForFunction(() => window.__ep.view().invalidChainId === false, undefined, {timeout: 15_000});
		const state = await view(run);
		expect(state.switchingChain).toBe(false);
		expect(state.error).toBeUndefined();

		const sent = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.send()),
		);
		expect(sent.popups).toHaveLength(0);
		expect(sent.result).toMatchObject({ok: false, code: 4100});
	});

	it('after adding a chain, a reload keeps it connected and sending works', async () => {
		run = await startRun(server);
		await connect(run);
		await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.switchWalletChain()),
		);
		await run.open();
		await run.page.waitForFunction(
			() => window.__ep.view().step === 'WalletConnected' && window.__ep.view().invalidChainId === false,
			undefined,
			{timeout: 30_000},
		);
		await sendAndMine(run);
	});

	it('a refused add leaves the wallet where it was, with no error', async () => {
		run = await startRun(server);
		await connect(run);
		const {result, popups} = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.switchWalletChain()),
			'reject',
		);
		expect(result).toEqual({ok: true});
		expect(popups).toHaveLength(1);
		expect(popups[0]).toMatch(/additional network details/i);
		const state = await view(run);
		expect(state.walletChainId).toBe('1');
		expect(state.invalidChainId).toBe(true);
		expect(state.switchingChain).toBe(false);
		expect(state.error).toBeUndefined();
	});

	it('a chain the user added in MetaMask after connecting: the site asks to use it, and can send on it', async () => {
		// Not the #47773 shape: the network is the USER's, and MetaMask asks the user to let the
		// site use it ("Use your enabled networks"), which does give the site its account there.
		run = await startRun(server);
		await connect(run);
		await userAddsNetwork(run);

		const {result, popups} = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.switchWalletChain()),
		);
		expect(result).toEqual({ok: true});
		expect(popups).toHaveLength(1);
		expect(popups[0]).not.toMatch(/additional network details|connect this website/i);
		await run.page.waitForFunction(() => window.__ep.view().invalidChainId === false, undefined, {timeout: 15_000});
		await sendAndMine(run);
	});

	it('a refused switch leaves the wallet where it was, with no error', async () => {
		run = await startRun(server);
		await connect(run);
		await userAddsNetwork(run);

		const {result, popups} = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.switchWalletChain()),
			'reject',
		);
		expect(result).toEqual({ok: true});
		expect(popups).toHaveLength(1);
		const state = await view(run);
		expect(state.walletChainId).toBe('1');
		expect(state.invalidChainId).toBe(true);
		expect(state.switchingChain).toBe(false);
		expect(state.error).toBeUndefined();
	});

	it('switches between two chains the site added, and sends on each', async () => {
		run = await startRun(server);
		const second = await startAnvil();
		try {
			await connect(run);
			await withWallet(
				run.metamask.context,
				run.page.evaluate(() => window.__ep.switchWalletChain()),
			);
			await sendAndMine(run);

			const other = {
				id: second.chainId,
				name: `Dev ${second.chainId}`,
				rpcUrls: {default: {http: [second.url]}},
				nativeCurrency: {name: 'Ether', symbol: 'ETH', decimals: 18},
			};
			const added = await withWallet(
				run.metamask.context,
				run.page.evaluate((o) => window.__ep.switchWalletChain(o), other),
			);
			expect(added.result).toEqual({ok: true});
			await run.page.waitForFunction((id) => window.__ep.view().walletChainId === id, String(second.chainId), {
				timeout: 15_000,
			});

			// And back to the first, which is now known to MetaMask: a switch, not an add.
			const back = await withWallet(
				run.metamask.context,
				run.page.evaluate(() => window.__ep.switchWalletChain()),
			);
			expect(back.result).toEqual({ok: true});
			for (const popup of back.popups) expect(popup).not.toMatch(/additional network details|connect this website/i);
			await run.page.waitForFunction(() => window.__ep.view().invalidChainId === false, undefined, {timeout: 15_000});
			await sendAndMine(run);
		} finally {
			await second.close();
		}
	});
});

describe('send', () => {
	it('a refused transaction reaches the app as a 4001', async () => {
		run = await startRun(server);
		// On a chain known before connecting, so this is about the refusal and nothing else.
		await userAddsNetwork(run);
		await connect(run);
		await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.switchWalletChain()),
		);
		await run.page.waitForFunction(() => window.__ep.view().invalidChainId === false, undefined, {timeout: 15_000});
		const {result} = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.send()),
			'reject',
		);
		expect(result).toMatchObject({ok: false, code: 4001});
	});

	it('is refused by the library, before reaching MetaMask, while the wallet is on another chain', async () => {
		run = await startRun(server);
		await connect(run);
		const {result, popups} = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.send()),
		);
		expect(popups).toHaveLength(0);
		expect(result).toMatchObject({ok: false});
		expect((result as {message: string}).message).toMatch(/different chain/);
	});
});

describe('sign in with the wallet (walletOnly SignedIn)', () => {
	it('signs in after the signature prompt', async () => {
		run = await startRun(server, {target: 'SignedIn'});
		await connect(run);
		const {result, popups} = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.requestSignature()),
		);
		expect(result).toEqual({ok: true});
		expect(popups).toHaveLength(1);
		const state = await view(run);
		expect(state.step).toBe('SignedIn');
	});

	it('signs in after the site added its chain (MetaMask #47773 refuses signatures there too)', async () => {
		run = await startRun(server, {target: 'SignedIn'});
		await connect(run);
		await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.switchWalletChain()),
		);
		await run.page.waitForFunction(() => window.__ep.view().invalidChainId === false, undefined, {timeout: 15_000});
		const {result, popups} = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.requestSignature()),
		);
		expect(result).toEqual({ok: true});
		expect(popups).toHaveLength(1);
		expect((await view(run)).step).toBe('SignedIn');
	});

	it('a refused signature leaves the wallet connected, not signed in', async () => {
		run = await startRun(server, {target: 'SignedIn'});
		await connect(run);
		const {popups} = await withWallet(
			run.metamask.context,
			run.page.evaluate(() => window.__ep.requestSignature()),
			'reject',
		);
		expect(popups).toHaveLength(1);
		const state = await view(run);
		expect(state.step).toBe('WalletConnected');
		expect(state.error?.reason).toBeDefined();
	});
});
