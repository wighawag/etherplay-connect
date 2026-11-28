import type {Readable} from 'sveltore';

export function createStorePromise<U, T, V extends Readable<T>>(
	store: V,
	executor: (resolve: (value: U | PromiseLike<U>) => void, reject: (reason?: any) => void) => void,
): Promise<U> & V {
	const storePromise = new Promise<U>(executor) as Promise<U> & V;

	for (const key of Object.keys(store)) {
		if (key === 'then') {
			throw new Error(`then field is not allowed`);
		}
		if (key == 'finally') {
			throw new Error(`finally field is not allowed`);
		}
		(storePromise as any)[key] = (store as any)[key];
	}

	return storePromise;
}

/**
 * A wallet call that did not answer within its timeout.
 *
 * TYPED, so that a consumer can tell "the wallet did not answer in time" from every other failure
 * without matching this library's wording: a connection failure caused by it carries the reason
 * `wallet-unresponsive`. The message keeps the text `withTimeout` always used, so anything already
 * logging or matching it is unaffected.
 *
 * A slow answer is not a broken wallet. A wallet backed by a local dev node that serves one request
 * at a time answers late whenever a heavy read is in progress, and a locked or busy extension may
 * not answer at all until the user looks at it, so this is worth a retry rather than a diagnosis.
 */
export class WalletTimeoutError extends Error {
	override readonly name = 'TimeoutError';
	/** How long the call was given, in milliseconds. */
	readonly timeoutMs: number;
	/** The wallet request that timed out (e.g. `eth_chainId`), when the caller named it. */
	readonly request?: string;
	constructor(timeoutMs: number, message?: string, request?: string) {
		super(message || `Promise timed out after ${timeoutMs}ms`);
		this.timeoutMs = timeoutMs;
		this.request = request;
	}
}

/**
 * Wraps any promise with a timeout
 * @param promise The promise to wrap with a timeout
 * @param timeoutMs Timeout in milliseconds
 * @param timeoutMessage Optional custom error message for timeout
 * @param request Optional name of the wallet request, carried on the {@link WalletTimeoutError}
 * @returns A new promise that resolves/rejects with the original promise result, or rejects with a
 *   {@link WalletTimeoutError} when it times out
 */
export function withTimeout<T>(
	promise: Promise<T>,
	timeoutMs: number = 5000,
	timeoutMessage?: string,
	request?: string,
): Promise<T> {
	// Create a promise that rejects after the specified timeout
	let id: ReturnType<typeof setTimeout> | undefined;
	const timeoutPromise = new Promise<never>((_, reject) => {
		id = setTimeout(() => {
			if (id !== undefined) {
				// console.log(`time out reached`);
				clearTimeout(id);
				id = undefined;
				reject(new WalletTimeoutError(timeoutMs, timeoutMessage, request));
			}
		}, timeoutMs);
	});

	// Cancel the pending timer as soon as the raced promise settles, EITHER WAY.
	//
	// This branch exists only for that side effect: the value and the error are propagated by the
	// `Promise.race` below, which attaches its own handlers to `promise`. But a `.then(onFulfilled)`
	// with no rejection handler creates a SECOND derived promise that rejects with nowhere to go, so
	// every rejecting call wrapped in `withTimeout` used to emit an unhandled rejection: noise in the
	// console, a crash under `--unhandled-rejections=strict`, and a spurious error in test runs that
	// treat unhandled rejections as failures. A wallet refusing to authorize accounts (EIP-1193 4100)
	// or a user declining a prompt (4001) is an ordinary, fully handled outcome and must stay quiet.
	//
	// Handling both settle paths also stops the timer leaking on the rejection path: it used to stay
	// pending for the full `timeoutMs` after the promise had already failed.
	const clearPendingTimeout = () => {
		if (id !== undefined) {
			clearTimeout(id);
			id = undefined;
		}
	};
	promise.then(clearPendingTimeout, clearPendingTimeout);

	// Race the original promise against the timeout
	return Promise.race([promise, timeoutPromise]);
}
