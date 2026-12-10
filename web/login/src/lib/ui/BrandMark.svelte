<script lang="ts">
	import {cn} from '$lib/shadcn/utils.js';

	// branding/logo.svg, inlined so it follows the theme: the bars are `currentColor`, and only the
	// chevron wears the accent (see branding/README.md, "The chevron is the only accent").
	let {class: className}: {class?: string} = $props();
</script>

<svg
	xmlns="http://www.w3.org/2000/svg"
	viewBox="12 32 220 192"
	class={cn('text-brand-ink', className)}
	role="img"
	aria-label="Etherplay Connect"
>
	<g fill="none" stroke="currentColor" stroke-width="28" stroke-linecap="round">
		<path d="M26 72 H101" />
		<path d="M26 128 H157" />
		<path d="M26 184 H101" />
	</g>
	<path
		d="M136 48 L216 128 L136 208"
		fill="none"
		stroke="#3b82f6"
		stroke-width="32"
		stroke-linecap="round"
		stroke-linejoin="round"
	/>
</svg>
