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
const APP_CSS = readFileSync(join(ROOT, 'app.css'), 'utf8');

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

// --- THE THEME TOKENS ------------------------------------------------------------------------
//
// Since the shadcn reskin, nearly every colour on the page comes from the custom properties in
// `app.css` (`text-muted-foreground`, `bg-primary`, ...), not from a component's own CSS. So the
// pairs those utilities are used in are checked HERE, against the tokens themselves, in both
// schemes; the per-component walk below still covers whatever a component styles by hand.

// OKLCH as shadcn writes it (`oklch(0.556 0 0)`), to sRGB hex. Alpha is not supported: a token
// with one is never used as text or as a solid background in the pairs below.
function oklchToHex(l: number, c: number, hDeg: number): string {
	const h = (hDeg * Math.PI) / 180;
	const a = c * Math.cos(h);
	const b = c * Math.sin(h);
	const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const linear = [
		4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
		-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
		-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
	];
	return (
		'#' +
		linear
			.map((v) => Math.min(1, Math.max(0, v)))
			.map((v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
			.map((v) =>
				Math.round(v * 255)
					.toString(16)
					.padStart(2, '0'),
			)
			.join('')
	);
}

function tokenColour(value: string): string | undefined {
	const v = value.trim();
	const ok = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(v);
	if (ok) return oklchToHex(Number(ok[1]), Number(ok[2]), Number(ok[3]));
	return hex(v);
}

// The `:root { --x: ... }` declarations at the top level (light) and inside the dark media query.
function tokens(scheme: Scheme): Record<string, string> {
	const darkAt = APP_CSS.search(/@media\s*\(prefers-color-scheme:\s*dark\)\s*{\s*:root/);
	const lightBlock = /:root\s*{([^}]*)}/.exec(APP_CSS)?.[1] ?? '';
	const darkBlock = darkAt === -1 ? '' : (/:root\s*{([^}]*)}/.exec(APP_CSS.slice(darkAt))?.[1] ?? '');
	const read = (block: string) =>
		Object.fromEntries([...block.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
	return scheme === 'light' ? read(lightBlock) : {...read(lightBlock), ...read(darkBlock)};
}

function token(scheme: Scheme, name: string): string {
	const value = tokens(scheme)[name];
	const colour = value === undefined ? undefined : tokenColour(value);
	if (!colour) throw new Error(`--${name} (${scheme}) is missing or not a colour this test can read: ${value}`);
	return colour;
}

// The page's backgrounds, read from the tokens rather than restated, so they cannot drift apart.
const PAGE = {light: token('light', 'background'), dark: token('dark', 'background')};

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
	it('paints the page with the background token', () => {
		expect(APP_CSS).toMatch(/body\s*{[^}]*@apply[^}]*bg-background/);
	});

	// [text token, background token, what uses the pair, minimum ratio]. 4.5:1 is WCAG AA for text;
	// 3:1 is its minimum for icons and other non-text marks.
	type Colour = string | ((scheme: Scheme) => string);
	const PAIRS: [Colour, Colour, string, number][] = [
		['foreground', 'background', 'body text and titles', 4.5],
		['muted-foreground', 'background', 'descriptions and hints', 4.5],
		['card-foreground', 'card', 'text in a card', 4.5],
		['muted-foreground', 'card', 'hints in a card', 4.5],
		['primary-foreground', 'primary', 'primary buttons', 4.5],
		['secondary-foreground', 'secondary', 'secondary buttons', 4.5],
		['destructive', 'card', '"will not let you in without this", in a card', 4.5],
		[
			'destructive',
			// The destructive button: `bg-destructive/10`, and `/20` in dark, over the page.
			(scheme) => mix(token(scheme, 'destructive'), PAGE[scheme], scheme === 'dark' ? 0.2 : 0.1),
			'destructive buttons (Deny, Not this one)',
			4.5,
		],
		[
			'destructive',
			// The destructive button on hover: `hover:bg-destructive/15`, also in dark (button.svelte). Not
			// shadcn's `/20` and `dark:/30`, which put the red text under 4.5:1.
			(scheme) => mix(token(scheme, 'destructive'), PAGE[scheme], 0.15),
			'destructive buttons, hovered',
			4.5,
		],
		[
			'primary-foreground',
			// The default button on hover: `hover:bg-primary/95` over the page (button.svelte). Not shadcn's
			// `/80`, which washes the fill out under the white text.
			(scheme) => mix(token(scheme, 'primary'), PAGE[scheme], 0.95),
			'primary buttons, hovered',
			4.5,
		],
		['foreground', 'card', 'text inherited inside a card (CriticalError, the permission card)', 4.5],
		['muted-foreground', 'popover', 'labels in the contract popover', 4.5],
		['popover-foreground', 'popover', 'the contract popover', 4.5],
		[
			// The error banner: Alert's description is `text-destructive/90` on `bg-card`.
			(scheme) => mix(token(scheme, 'destructive'), token(scheme, 'card'), 0.9),
			'card',
			'the error banner',
			4.5,
		],
		['primary', (scheme) => mix(token(scheme, 'primary'), PAGE[scheme], 0.1), 'heading icons', 3],
		['destructive', (scheme) => mix(token(scheme, 'destructive'), PAGE[scheme], 0.1), 'warning icons', 3],
	];
	for (const [text, background, use, minimum] of PAIRS) {
		for (const scheme of ['light', 'dark'] as const) {
			const name = (c: Colour, fallback: string) => (typeof c === 'string' ? `--${c}` : fallback);
			it(`${name(text, 'tinted text')} on ${name(background, 'its tinted background')} (${use}) in ${scheme} mode`, () => {
				const fg = typeof text === 'string' ? token(scheme, text) : text(scheme);
				const bg = typeof background === 'string' ? token(scheme, background) : background(scheme);
				const ratio = contrast(fg, bg);
				expect(ratio, `${fg} on ${bg} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(minimum);
			});
		}
	}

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
