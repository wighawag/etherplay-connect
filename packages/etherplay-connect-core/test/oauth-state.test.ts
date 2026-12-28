import {beforeEach, describe, expect, it} from 'vitest';
import {isOAuthStateKnown, startOAuthState} from '../src/oauth-state.js';

const HOUR = 60 * 60 * 1000;

describe('the state of an OAuth sign-in', () => {
	let kept: Record<string, string>;
	const storage = {
		getItem: (key: string) => kept[key] ?? null,
		setItem: (key: string, value: string) => void (kept[key] = value),
	};
	beforeEach(() => (kept = {}));

	it('is known to the browser that started it, also after a reload of the callback', () => {
		const state = startOAuthState(storage, 0);
		expect(isOAuthStateKnown(state, storage, 1000)).toBe(true);
		expect(isOAuthStateKnown(state, storage, 2000)).toBe(true);
	});

	it('is refused when absent, invented, or when nothing was started', () => {
		expect(isOAuthStateKnown('invented', storage, 0)).toBe(false);
		startOAuthState(storage, 0);
		for (const state of [null, undefined, '', 'invented']) {
			expect(isOAuthStateKnown(state, storage, 0)).toBe(false);
		}
	});

	it('survives the clock being set back a little', () => {
		expect(isOAuthStateKnown(startOAuthState(storage, 5000), storage, 1000)).toBe(true);
	});

	it('expires', () => {
		const state = startOAuthState(storage, 0);
		expect(isOAuthStateKnown(state, storage, HOUR - 1)).toBe(true);
		expect(isOAuthStateKnown(state, storage, HOUR)).toBe(false);
	});

	it('keeps sign-ins started side by side apart, and a bounded number of them', () => {
		const states = Array.from({length: 12}, (_, i) => startOAuthState(storage, i));
		expect(new Set(states).size).toBe(12);
		expect(states.map((s) => isOAuthStateKnown(s, storage, 20))).toEqual([false, false, ...Array(10).fill(true)]);
	});

	it('survives whatever else is under its key', () => {
		for (const junk of ['not json', '{}', '[null, 1, {"state": 1}]']) {
			kept = {__etherplay_oauth_states: junk};
			expect(isOAuthStateKnown('x', storage, 0)).toBe(false);
			expect(isOAuthStateKnown(startOAuthState(storage, 0), storage, 0)).toBe(true);
		}
	});
});
