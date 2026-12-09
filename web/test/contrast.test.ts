import {describe, it, expect} from 'vitest';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import {parse} from 'svelte/compiler';

/**
 * Every text colour the login host sets is readable in BOTH colour schemes.
 *
 * The consent page shipped with `p {color: #222222}` and no dark-mode rule, so on a phone in dark
 * mode "<origin> is asking for:" was dark grey on the page's near-black (demo-fixes DF5,
 * 2026-12-08). Each component scopes its own styles, so a component that forgets the dark rule
 * gets no help from the others. This reads each component's CSS with Svelte's own parser and
 * checks WCAG AA (4.5:1) for every rule that sets `color`, against the rule's own background when
 * it sets one (a button, a banner), and against the page's otherwise.
 */

const ROOT = join(__dirname, '..', 'login', 'src');

// The page's backgrounds, from `login/src/app.css` (checked below, so they cannot drift apart).
const PAGE = {light: '#ffffff', dark: '#13171f'};

const NAMED: Record<string, string> = {white: '#ffffff', black: '#000000'};

type Scheme = 'light' | 'dark';
type Colours = {color?: string; background?: string; opacity?: number};
type Entry = {
	selector: string;
	light: Colours;
	dark: Colours;
	inheritedBackground: {light?: string; dark?: string};
	// `opacity` of the rules this one is nested in: the text and the background are both drawn
	// through it, over the page.
	inheritedOpacity: {light: number; dark: number};
};

function hex(value: string | undefined): string | undefined {
	if (!value) return undefined;
	const v = value.trim().toLowerCase();
	if (NAMED[v]) return NAMED[v];
	if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
	if (/^#[0-9a-f]{6}$/.test(v)) return v;
	return undefined;
}

function luminance(colour: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = parseInt(colour.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function mix(colour: string, under: string, alpha: number): string {
	const channel = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16);
	return (
		'#' +
		[1, 3, 5]
			.map((i) => Math.round(alpha * channel(colour, i) + (1 - alpha) * channel(under, i)))
			.map((v) => v.toString(16).padStart(2, '0'))
			.join('')
	);
}

function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

function components(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return components(path);
		return name.endsWith('.svelte') ? [path] : [];
	});
}

function entriesOf(file: string): Entry[] {
	const source = readFileSync(file, 'utf8');
	const css = parse(source, {modern: true}).css;
	if (!css) return [];
	const bySelector = new Map<string, Entry>();

	function walk(
		nodes: any[],
		scheme: Scheme,
		parentSelector: string,
		inheritedBackground: Entry['inheritedBackground'],
		inheritedOpacity: Entry['inheritedOpacity'],
	) {
		for (const node of nodes) {
			if (node.type === 'Atrule') {
				const dark = node.name === 'media' && /prefers-color-scheme:\s*dark/.test(node.prelude);
				if (node.block)
					walk(node.block.children, dark ? 'dark' : scheme, parentSelector, inheritedBackground, inheritedOpacity);
			} else if (node.type === 'Rule') {
				// A selector list (`.small, .permissions`) sets the same colours on each of its selectors.
				const list = source
					.slice(node.prelude.start, node.prelude.end)
					.split(',')
					.map((s) => s.trim());
				const declarations = node.block.children.filter((child: any) => child.type === 'Declaration');
				const nested = node.block.children.filter((child: any) => child.type !== 'Declaration');
				for (const own of list) {
					const selector = parentSelector ? `${parentSelector} ${own}` : own;
					const entry: Entry = bySelector.get(selector) ?? {
						selector,
						light: {},
						dark: {},
						inheritedBackground,
						inheritedOpacity,
					};
					bySelector.set(selector, entry);
					for (const declaration of declarations) {
						if (declaration.property === 'color') entry[scheme].color = declaration.value;
						if (declaration.property === 'background-color' || declaration.property === 'background') {
							entry[scheme].background = declaration.value;
						}
						if (declaration.property === 'opacity') entry[scheme].opacity = Number(declaration.value);
					}
					walk(
						nested,
						scheme,
						selector,
						{
							light: entry.light.background ?? inheritedBackground.light,
							dark: entry.dark.background ?? entry.light.background ?? inheritedBackground.dark,
						},
						{
							light: inheritedOpacity.light * (entry.light.opacity ?? 1),
							dark: inheritedOpacity.dark * (entry.dark.opacity ?? entry.light.opacity ?? 1),
						},
					);
				}
			}
		}
	}
	walk(css.children, 'light', '', {}, {light: 1, dark: 1});
	return [...bySelector.values()];
}

describe('the login host is readable in both colour schemes', () => {
	it('draws on the backgrounds this test assumes', () => {
		const app = readFileSync(join(ROOT, 'app.css'), 'utf8');
		expect(app).toMatch(/body\s*{[^}]*background-color:\s*white/);
		expect(app).toMatch(/prefers-color-scheme:\s*dark\)\s*{\s*body\s*{[^}]*background-color:\s*#13171f/);
	});

	for (const file of components(ROOT)) {
		const name = relative(ROOT, file);
		for (const entry of entriesOf(file)) {
			if (!entry.light.color && !entry.dark.color) continue;
			// Placeholders are hint text, which WCAG does not hold to 4.5:1; not checked.
			if (entry.selector.includes('::placeholder')) continue;
			for (const scheme of ['light', 'dark'] as const) {
				it(`${name}: \`${entry.selector}\` in ${scheme} mode`, () => {
					const text = hex(scheme === 'dark' ? (entry.dark.color ?? entry.light.color) : entry.light.color);
					const background = hex(
						scheme === 'dark'
							? (entry.dark.background ?? entry.light.background ?? entry.inheritedBackground.dark ?? PAGE.dark)
							: (entry.light.background ?? entry.inheritedBackground.light ?? PAGE.light),
					);
					// A colour this test cannot read (a variable, `inherit`) fails, rather than passing unchecked.
					expect(text, `unreadable colour in ${entry.selector}`).toBeDefined();
					expect(background, `unreadable background in ${entry.selector}`).toBeDefined();
					const own = scheme === 'dark' ? (entry.dark.opacity ?? entry.light.opacity) : entry.light.opacity;
					const ownBackground =
						scheme === 'dark' ? (entry.dark.background ?? entry.light.background) : entry.light.background;
					// Opacity on a rule drawn over a parent's background mixes the text with THAT background,
					// which this model does not do; fail rather than compute a wrong ratio.
					expect(
						own === undefined || own >= 1 || ownBackground !== undefined,
						`${entry.selector} sets opacity over a background it does not set itself, which this test does not model`,
					).toBe(true);
					const opacity = entry.inheritedOpacity[scheme] * (own ?? 1);
					const drawnText = mix(text!, PAGE[scheme], opacity);
					const drawnBackground = mix(background!, PAGE[scheme], opacity);
					const ratio = contrast(drawnText, drawnBackground);
					expect(ratio, `${drawnText} on ${drawnBackground} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
				});
			}
		}
	}
});
