/**
 * THE CALLBACK MUST ANSWER A SIGN-IN THIS BROWSER STARTED.
 *
 * The provider's answer comes back as credentials in a URL, and a URL can be made by anybody: a link
 * carrying the attacker's own credentials signed whoever opened it into the ATTACKER's account, and
 * what they then did or deposited was the attacker's. So starting writes a random value here and
 * sends it on the round trip, and a callback without it is refused.
 *
 * In `localStorage` and not `sessionStorage`, because a provider's page or app may bring the user
 * back in another tab. Nothing is lost by that: what matters is that no other site can read it.
 * Not consumed on use either: a phone may reload the tab while the user is still approving, and only
 * this browser knows the value. It expires instead.
 */
const STORAGE_KEY = '__etherplay_oauth_states';
const LIFETIME_MS = 60 * 60 * 1000;
const MAX_KEPT = 10;

/** Where the value travels in the callback URL. */
export const OAUTH_STATE_PARAM = 'oauth-state';

type Started = {state: string; at: number};
type StateStorage = Pick<Storage, 'getItem' | 'setItem'>;

function read(storage: StateStorage, now: number): Started[] {
	let entries: unknown;
	try {
		entries = JSON.parse(storage.getItem(STORAGE_KEY) || '[]');
	} catch {
		return [];
	}
	if (!Array.isArray(entries)) {
		return [];
	}
	return entries.filter(
		(entry): entry is Started =>
			typeof entry?.state === 'string' &&
			typeof entry.at === 'number' &&
			// either way, so that a clock corrected meanwhile refuses nobody
			Math.abs(now - entry.at) < LIFETIME_MS,
	);
}

/** Remember that a sign-in starts here, and return the value its callback must carry. */
export function startOAuthState(storage: StateStorage = window.localStorage, now: number = Date.now()): string {
	const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
	storage.setItem(STORAGE_KEY, JSON.stringify([...read(storage, now), {state, at: now}].slice(-MAX_KEPT)));
	return state;
}

/** Whether `state` is one a sign-in started in this browser is waiting for. */
export function isOAuthStateKnown(
	state: string | null | undefined,
	storage: StateStorage = window.localStorage,
	now: number = Date.now(),
): boolean {
	return !!state && read(storage, now).some((entry) => entry.state === state);
}
