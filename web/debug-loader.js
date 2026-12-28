const BLOCK = /[ \t]*<!-- debug-loader:start[\s\S]*?debug-loader:end -->\n?/;

/**
 * Take the `?eruda` loader out of every page of a build that is not a development one.
 *
 * It writes a script tag from a query parameter, naming any package of a public CDN. That is a
 * convenience on a host holding test accounts and code execution by link on one holding real ones,
 * so the production host does not check the parameter: it does not contain the loader.
 */
export function stripDebugLoader(mode) {
	return {
		name: 'etherplay-strip-debug-loader',
		transformIndexHtml: {
			order: 'pre',
			handler(html) {
				if (mode === 'development') {
					return html;
				}
				const stripped = html.replace(BLOCK, '');
				// A renamed marker must fail the build, not ship the loader.
				if (/eruda|jsdelivr/i.test(stripped)) {
					throw new Error('the debug loader is still in a page of a production build');
				}
				return stripped;
			},
		},
	};
}
