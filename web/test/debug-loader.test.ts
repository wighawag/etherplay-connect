import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it} from 'vitest';
import {stripDebugLoader} from '../debug-loader.js';

const page = readFileSync(resolve(__dirname, '../login/index.html'), 'utf-8');
const build = (mode: string, html = page) => stripDebugLoader(mode).transformIndexHtml.handler(html);

/** `?eruda=<package>` ran any npm package on the origin that holds the accounts. */
describe('the debug loader of the login page', () => {
	it('is not in a production build, nor in any mode that is not development', () => {
		for (const mode of ['production', 'staging', 'test']) {
			const html = build(mode);
			expect(html).not.toMatch(/eruda|jsdelivr|document\.write/);
			expect(html).toContain('<div id="app"');
			expect(html).toContain('src="./src/main.ts"');
		}
	});

	it('stays in the development build', () => {
		expect(build('development')).toBe(page);
	});

	it('fails the build when the markers no longer cover it', () => {
		expect(() => build('production', page.replace('debug-loader:start', 'renamed'))).toThrow(/debug loader/);
	});
});
