import {bootstrap, type Dappwright} from '@tenkeylabs/dappwright';
import type {BrowserContext, Page} from 'playwright-core';

/**
 * A REAL MetaMask, driven by dappwright, headless.
 *
 * Every other test in this repo answers for the wallet with a double, and a double answers what its
 * author believed a wallet does. MetaMask is the wallet most users bring, it prompts for everything,
 * and it has regressed under the library before (see the add-chain test and MetaMask #47773), so the
 * library's MetaMask road is checked against the extension itself.
 *
 * Each test gets its OWN MetaMask: its own Chromium profile, onboarded with the test mnemonic, so
 * no test inherits another's networks, permissions or nonce cache.
 */

/**
 * The MetaMask release dappwright drives. dappwright pins a recommended one per release because its
 * selectors track MetaMask's UI, so move both together (`MetaMaskWallet.recommendedVersion`).
 * 13.50.0 cannot be driven by dappwright 2.13.20 headless. `E2E_METAMASK_VERSION` tries another one.
 */
export const METAMASK_VERSION: string = process.env.E2E_METAMASK_VERSION || '13.56.0';

/** The mnemonic every dev node funds (anvil's and hardhat's default). Account 1 in MetaMask is its index 0. */
export const TEST_MNEMONIC = 'test test test test test test test test test test test junk';
export const TEST_ACCOUNT = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';

export type MetaMask = {
	wallet: Dappwright;
	context: BrowserContext;
	close: () => Promise<void>;
};

export async function startMetaMask(): Promise<MetaMask> {
	const [wallet, , context] = await bootstrap('', {
		wallet: 'metamask',
		version: METAMASK_VERSION,
		seed: TEST_MNEMONIC,
		headless: !process.env.E2E_HEADED,
	});
	return {wallet, context, close: () => context.close()};
}

/**
 * Where MetaMask shows a request: its popup (`notification.html`), or, when one of its own tabs is
 * open and in front (dappwright's `home.html`, after a network was added through the UI), that tab.
 */
const WALLET_PAGE = /^chrome-extension:\/\/[^/]+\/(notification|home)\.html/;

function buttons(page: Page, answer: 'confirm' | 'reject') {
	return answer === 'confirm'
		? page
				.getByTestId('confirm-footer-button')
				.or(page.getByTestId('confirm-btn'))
				.or(page.getByTestId('confirmation-submit-button'))
				.or(page.getByTestId('page-container-footer-next'))
				.first()
		: page
				.getByTestId('confirm-footer-cancel-button')
				.or(page.getByTestId('cancel-btn'))
				.or(page.getByTestId('confirmation-cancel-button'))
				.or(page.getByTestId('page-container-footer-cancel'))
				.first();
}

/**
 * A MetaMask page showing a request, or undefined. Does not wait.
 *
 * MetaMask keeps its popup window open after an answer, and reuses it for the next request, so "a
 * popup is open" does not mean "a request is waiting": a request is waiting when its answer buttons
 * are on screen.
 */
export async function pendingPopup(context: BrowserContext): Promise<Page | undefined> {
	for (const page of context.pages()) {
		if (page.isClosed() || !WALLET_PAGE.test(page.url())) continue;
		if (
			await buttons(page, 'confirm')
				.isVisible()
				.catch(() => false)
		)
			return page;
	}
	return undefined;
}

/** Wait up to `timeout` for a request to show in MetaMask. */
export async function waitForPendingPopup(context: BrowserContext, timeout = 30_000): Promise<Page | undefined> {
	const deadline = Date.now() + timeout;
	for (;;) {
		const popup = await pendingPopup(context);
		if (popup) return popup;
		if (Date.now() > deadline) return undefined;
		await new Promise((r) => setTimeout(r, 200));
	}
}

async function textOf(page: Page): Promise<string | undefined> {
	if (page.isClosed()) return undefined;
	return page
		.locator('body')
		.innerText({timeout: 2_000})
		.catch(() => undefined);
}

/**
 * Answer MetaMask's current request, whatever it is (connect, add a network, switch, sign, a
 * transaction), and return what it said so a test can assert on it.
 *
 * MetaMask names its buttons differently per screen, hence the alternatives. The text is read with
 * `innerText` because `evaluate` fails in MetaMask's pages under LavaMoat.
 */
export type Answer = 'confirm' | 'reject' | ((screen: string) => 'confirm' | 'reject');

export async function answerInWallet(context: BrowserContext, answerWith: Answer, timeout = 30_000): Promise<string> {
	const popup = await waitForPendingPopup(context, timeout);
	if (!popup) throw new Error(`no MetaMask request within ${timeout}ms`);
	await buttons(popup, 'confirm').waitFor({state: 'visible', timeout});
	// Let the screen settle before reading it: MetaMask renders a request in steps.
	await popup.waitForTimeout(300);
	const text = (await textOf(popup)) ?? '';
	const answer = typeof answerWith === 'function' ? answerWith(text) : answerWith;
	const button = buttons(popup, answer);
	if (process.env.E2E_WALLET_DEBUG) {
		console.log(`[wallet ${answer}] ${popup.url()}\n${text.slice(0, 800)}`);
	}
	await button.click({timeout});
	// The answered screen stays up for a moment while MetaMask processes it. Wait until it is gone
	// (the window closed, or it moved on to the next request), so it is never answered twice.
	const deadline = Date.now() + 15_000;
	while (Date.now() < deadline) {
		const now = await textOf(popup);
		if (now === undefined || now !== text) break;
		await new Promise((r) => setTimeout(r, 200));
	}
	return text;
}

export const confirmInWallet = (context: BrowserContext, timeout?: number) =>
	answerInWallet(context, 'confirm', timeout);
export const rejectInWallet = (context: BrowserContext, timeout?: number) => answerInWallet(context, 'reject', timeout);

/**
 * Run `action` in the page and answer every MetaMask request it raises with `answer`, until it
 * settles. Returns the action's result and the text of each request answered, in order. A request
 * refused before any prompt simply settles with no popup.
 */
export async function withWallet<T>(
	context: BrowserContext,
	action: Promise<T>,
	answer: Answer = 'confirm',
	timeout = 60_000,
): Promise<{result: T; popups: string[]}> {
	const popups: string[] = [];
	let settled = false;
	let result!: T;
	let failure: unknown;
	action.then(
		(r) => {
			settled = true;
			result = r;
		},
		(e) => {
			settled = true;
			failure = e ?? new Error('action failed');
		},
	);
	const deadline = Date.now() + timeout;
	while (!settled) {
		if (Date.now() > deadline) throw new Error(`still waiting after ${timeout}ms; requests answered: ${popups.length}`);
		if (await pendingPopup(context)) {
			popups.push(await answerInWallet(context, answer, 15_000));
		} else {
			await new Promise((r) => setTimeout(r, 200));
		}
	}
	if (failure) throw failure;
	return {result, popups};
}
