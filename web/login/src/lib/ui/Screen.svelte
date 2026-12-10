<script lang="ts">
	import type {Snippet} from 'svelte';
	import {cn} from '$lib/shadcn/utils.js';
	import BrandMark from './BrandMark.svelte';

	/**
	 * The frame every popup screen sits in.
	 *
	 * TOP-ANCHORED by default, and that is the point of it: on a phone the keyboard covers the
	 * lower ~half of the screen, so an input that is vertically centred is under it and the browser
	 * scrolls the page to reveal it. Everything a user types into (email, OTP) is laid out to sit in
	 * the top third, so the keyboard opens over empty space and nothing moves.
	 *
	 * `center` is for screens with nothing to type, where there is no keyboard to make room for.
	 */
	let {children, center = false}: {children: Snippet; center?: boolean} = $props();
</script>

<main class="mx-auto flex min-h-dvh w-full max-w-sm flex-col px-5 pt-5 pb-8">
	<header class="flex items-center gap-2 text-muted-foreground select-none">
		<BrandMark class="h-4 w-auto" />
		<span class="font-display text-xs tracking-wider">etherplay</span>
	</header>
	<div class={cn('flex flex-1 flex-col gap-6', center ? 'justify-center pb-[12dvh]' : 'pt-8')}>
		{@render children()}
	</div>
</main>
