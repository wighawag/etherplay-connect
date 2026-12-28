import {writable, type Readable} from 'sveltore';
import {createStorePromise} from './utils.js';
import {importPublicKeyB64, deriveAesKey, b64ToBuf} from '@etherplay/connect-core';
import type {Error, Popup} from './popup.js';

/**
 * How a PACKAGED app (its page shown in a WebView) signs in through the user's own browser.
 *
 * A WebView has no usable popup: it carries none of the user's wallet extensions or sessions, and
 * identity providers refuse embedded views. So the wallet host opens in the system browser, where
 * there is no `window.opener` and no `BroadcastChannel` back to this page. What replaces them:
 *
 * 1. `open` hands the URL to the shell, which opens it in the system browser;
 * 2. the host encrypts its answer to this attempt's public key and redirects to
 *    `_etherplay_accounts.html` on the origin the app gave as its own;
 * 3. that gets it back to the shell, which passes it, still encrypted, to `onReturn`. Either
 *    - LOOPBACK (no `returnOrigin`): the shell serves this page's origin, and the bridge page POSTs
 *      the answer to `/__pagurus/return` on it. The path is fixed: ordinary websites serve the
 *      bridge page too, where a path taken from the URL would let any link make it POST anywhere;
 *    - or APP LINK (`returnOrigin`): the app is the verified handler of the bridge page's address on
 *      its website, so the operating system opens the app with it.
 *
 * The shell only ever carries ciphertext, and nothing it passes on is trusted: an answer counts only
 * if it carries this attempt's id and decrypts with this attempt's key.
 */
export type SystemBrowser = {
	/** Open `url` in the user's browser. Rejects if it could not be opened. */
	open(url: string): Promise<void>;
	/**
	 * Be told of every answer the shell was given, those that arrived before this call included:
	 * what the bridge page POSTed, or `{type: 'app-link', url}`. Returns the unsubscribe function.
	 */
	onReturn(listener: (message: unknown) => void): () => void;
	/**
	 * The origin of the app's website, when the system opens the app for
	 * `<returnOrigin>/_etherplay_accounts.html` (an Android App Link). The app then asks AS that
	 * website: the domain vouches for the app, so its accounts are the app's own.
	 */
	returnOrigin?: string;
};

type Answer = {id: string; iv: string; encryptedResult: string; ephemeralPublicKey: string};

/**
 * The attempt being waited for, kept in storage until it settles.
 *
 * A phone may kill the app while the user is in the browser, and it is the answer that starts it
 * again. Without the key the user would have signed in for nothing. The key opens one answer and
 * lives for an hour, beside the signed-in accounts this library already stores.
 */
type Attempt<C> = {id: string; privateKey: JsonWebKey; at: number; context: C};

const LIFETIME_MS = 60 * 60 * 1000;

function answerIn(message: any): Answer | undefined {
	if (message?.type === 'domain-redirect-result') {
		return message;
	}
	if (message?.type !== 'app-link') {
		return undefined;
	}
	try {
		const url = new URL(message.url);
		// In the fragment when the system opened the app itself, in the query when the bridge page's
		// button did: the URL of a button like that has its own use for the fragment.
		const params = new URLSearchParams(url.hash.length > 1 ? url.hash.slice(1) : url.search);
		const [id, iv, encryptedResult, ephemeralPublicKey] = ['id', 'iv', 'data', 'pubKey'].map((n) => params.get(n));
		return id && iv && encryptedResult && ephemeralPublicKey
			? {id, iv, encryptedResult, ephemeralPublicKey}
			: undefined;
	} catch {
		return undefined;
	}
}

/** The host's answer, or `undefined` when it was not made for this key. */
async function decryptAnswer<T>(
	answer: Answer,
	privateKey: CryptoKey,
): Promise<{result?: T; error?: Error} | undefined> {
	try {
		const hostKey = await importPublicKeyB64(answer.ephemeralPublicKey);
		const aesKey = await deriveAesKey(privateKey, hostKey, ['decrypt']);
		const plain = await window.crypto.subtle.decrypt(
			{name: 'AES-GCM', iv: b64ToBuf(answer.iv) as BufferSource},
			aesKey,
			b64ToBuf(answer.encryptedResult) as BufferSource,
		);
		return JSON.parse(new TextDecoder().decode(plain));
	} catch {
		// Not from the host we asked. IGNORED rather than failing the sign-in: any program on the device
		// can hand the shell something, and must not be able to end somebody's attempt.
		console.warn('[system-browser] ignored an answer that does not decrypt');
		return undefined;
	}
}

/**
 * @param storageKey where the pending attempt is kept
 * C is what the caller needs back with an answer that arrives after a restart. It is stored.
 */
export function createSystemBrowserLauncher<T, C>(browser: SystemBrowser, storageKey: string) {
	let replaceCurrent: ((error: Error) => void) | undefined;
	// Bumped by `abandon`: what was started before it is neither stored nor resumed any more.
	let generation = 0;
	let stopResuming: (() => void) | undefined;

	function pending(): Attempt<C> | undefined {
		try {
			const attempt = JSON.parse(localStorage.getItem(storageKey) || 'null');
			return attempt && Math.abs(Date.now() - attempt.at) < LIFETIME_MS ? attempt : undefined;
		} catch {
			return undefined;
		}
	}

	function discard() {
		try {
			localStorage.removeItem(storageKey);
		} catch {
			// No storage (blocked, or not a browser): nothing was kept either.
		}
	}

	function forget(id: string) {
		if (pending()?.id === id) {
			discard();
		}
	}

	async function remember(id: string, key: CryptoKey, context: C) {
		const rememberedIn = generation;
		const privateKey = await window.crypto.subtle.exportKey('jwk', key);
		if (rememberedIn !== generation) {
			return;
		}
		try {
			localStorage.setItem(storageKey, JSON.stringify({id, privateKey, at: Date.now(), context}));
		} catch (err) {
			// The attempt still works while this page lives.
			console.warn('[system-browser] could not store the attempt', err);
		}
	}

	function launchPopup(
		url: string,
		options: {decryptKeyPair: CryptoKeyPair; context: C},
	): Promise<T> & Readable<Popup> & {cancel: () => void} {
		replaceCurrent?.({message: 'popup replaced'});

		// Random, unlike the popup's counter: answers arrive from outside this page, so an answer to an
		// attempt made before a reload must not match one made after it.
		const id = Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (b) =>
			b.toString(16).padStart(2, '0'),
		).join('');

		const urlObject = new URL(url);
		urlObject.searchParams.append('origin', browser.returnOrigin || window.origin);
		urlObject.searchParams.append('id', id);
		urlObject.searchParams.append('system-browser', browser.returnOrigin ? 'app-link' : 'loopback');

		// `closed` stays false until the answer: this page cannot see the browser tab, so an app must
		// offer its own cancel button rather than wait for a closed popup.
		const _store = writable<Popup>({launched: false, closed: false, resolved: false});
		let settled = false;
		let unsubscribe: (() => void) | undefined;
		let resolvePromise: (value: T) => void;
		let rejectPromise: (error: Error) => void;

		function settle(error?: Error): boolean {
			if (settled) {
				return false;
			}
			settled = true;
			forget(id);
			unsubscribe?.();
			if (replaceCurrent === fail) {
				replaceCurrent = undefined;
			}
			_store.set({
				launched: true,
				closed: true,
				resolved: true,
				...(error ? {error: {message: 'errored', cause: error}} : {}),
			});
			return true;
		}

		function fail(error: Error) {
			if (settle(error)) {
				rejectPromise(error);
			}
		}

		async function onReturn(message: unknown) {
			const answer = answerIn(message);
			if (settled || answer?.id !== id) {
				return;
			}
			const opened = await decryptAnswer<T>(answer, options.decryptKeyPair.privateKey);
			if (opened?.error) {
				fail(opened.error);
			} else if (opened?.result && settle()) {
				resolvePromise(opened.result);
			}
		}

		async function start() {
			await remember(id, options.decryptKeyPair.privateKey, options.context);
			if (settled) {
				forget(id);
				return;
			}
			// Given out before the browser opens, which is when an app that shows it has a use for it, and not
			// before the attempt is stored: from here on, an answer can come from any browser of the device.
			const signInUrl = urlObject.toString();
			_store.set({launched: false, closed: false, resolved: false, url: signInUrl});
			await browser.open(signInUrl);
			if (!settled) {
				_store.set({launched: true, closed: false, resolved: false, url: signInUrl});
			}
		}

		const store = {
			subscribe: _store.subscribe,
			cancel() {
				fail({message: 'popup cancelled', type: 'cancelation'});
			},
		};

		return createStorePromise<T, Popup, Readable<Popup> & {cancel: () => void}>(store, (resolve, reject) => {
			resolvePromise = resolve;
			rejectPromise = reject;
			replaceCurrent = fail;
			// Listening before opening, so that no answer can be early.
			unsubscribe = browser.onReturn(onReturn);
			start().catch((cause) =>
				fail({message: 'could not open the browser', type: 'system-browser-unavailable', cause}),
			);
		});
	}

	/**
	 * Take the answer to an attempt made before this page was loaded, if one is still waited for.
	 *
	 * Nothing is shown meanwhile: the user may never come back to it, and an app that opened on
	 * "waiting for your browser" an hour later would be wrong more often than right.
	 *
	 * `stillWanted` is for an `onAnswer` that awaits: false once `abandon` was called.
	 */
	function resume(onAnswer: (result: T, context: C, stillWanted: () => boolean) => void) {
		if (typeof window === 'undefined') {
			return;
		}
		const attempt = pending();
		if (!attempt) {
			discard();
			return;
		}
		const resumedIn = generation;
		const stillWanted = () => resumedIn === generation;
		const unsubscribe = browser.onReturn(async (message) => {
			// A new sign-in replaced it.
			if (pending()?.id !== attempt.id) {
				unsubscribe();
				return;
			}
			const answer = answerIn(message);
			if (answer?.id !== attempt.id) {
				return;
			}
			const key = await window.crypto.subtle.importKey(
				'jwk',
				attempt.privateKey,
				{name: 'ECDH', namedCurve: 'P-256'},
				false,
				['deriveKey'],
			);
			const opened = await decryptAnswer<T>(answer, key);
			if (!opened || !stillWanted() || pending()?.id !== attempt.id) {
				return;
			}
			forget(attempt.id);
			unsubscribe();
			if (opened.result) {
				onAnswer(opened.result, attempt.context, stillWanted);
			}
		});
		stopResuming = unsubscribe;
	}

	/**
	 * The user went on to something else (signed out, cancelled, signs in another way): an attempt
	 * that is stored must not sign them in later. One this page still waits for is left to its caller.
	 */
	function abandon() {
		generation++;
		stopResuming?.();
		stopResuming = undefined;
		if (typeof window !== 'undefined') {
			discard();
		}
	}

	return {launchPopup, resume, abandon};
}
