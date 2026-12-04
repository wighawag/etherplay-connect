import {build} from 'vite';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Page} from 'playwright-core';
import {serveDirectory, type StaticServer} from './static-server.js';
import {startAnvil, type Anvil} from './anvil.js';
import {startMetaMask, type MetaMask} from './metamask.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..', 'app');
const outDir = path.join(here, '..', 'dist-app');

/**
 * The fixture app, built from the WORKSPACE packages (whatever is in each package's `dist/`, so run
 * `pnpm build:packages` first if they are stale) and served from 127.0.0.1, a secure context.
 */
export async function serveApp(): Promise<StaticServer> {
	await build({
		root: appRoot,
		logLevel: 'warn',
		build: {outDir, emptyOutDir: true, minify: false, sourcemap: true},
	});
	return serveDirectory(outDir);
}

export type Run = {
	anvil: Anvil;
	metamask: MetaMask;
	page: Page;
	/** Open the app (again) for the run's chain, or another, with a given target step. */
	open: (options?: {target?: 'WalletConnected' | 'SignedIn'; chain?: Anvil}) => Promise<Page>;
	close: () => Promise<void>;
};

/** One test's world: its own chain, its own MetaMask, and a page of the app in that MetaMask's profile. */
export async function startRun(
	server: StaticServer,
	options: {target?: 'WalletConnected' | 'SignedIn'} = {},
): Promise<Run> {
	const anvil = await startAnvil();
	let metamask: MetaMask | undefined;
	try {
		metamask = await startMetaMask();
		const mm = metamask;
		let page!: Page;
		const open: Run['open'] = async (o = {}) => {
			const chain = o.chain ?? anvil;
			const query = new URLSearchParams({
				chainId: String(chain.chainId),
				rpc: chain.url,
				chainName: `Dev ${chain.chainId}`,
				target: o.target ?? options.target ?? 'WalletConnected',
			});
			if (!page || page.isClosed()) {
				page = await mm.context.newPage();
				page.on('console', (m) => {
					if (m.type() === 'error' && process.env.E2E_WALLET_DEBUG) console.log(`[app] ${m.text().slice(0, 500)}`);
				});
			}
			await page.goto(`${server.url}/?${query}`);
			// In front, as the user's tab would be: MetaMask does not open its popup for a request from a
			// page behind one of its own tabs (dappwright leaves `home.html` in front after a UI action).
			await page.bringToFront();
			await page.waitForFunction(() => !!window.__ep && window.__ep.view().walletNames.length > 0, undefined, {
				timeout: 30_000,
			});
			run.page = page;
			return page;
		};
		const run: Run = {
			anvil,
			metamask: mm,
			page: undefined as unknown as Page,
			open,
			close: async () => {
				await mm.close().catch(() => {});
				await anvil.close();
			},
		};
		await open();
		return run;
	} catch (e) {
		await metamask?.close().catch(() => {});
		await anvil.close();
		throw e;
	}
}
