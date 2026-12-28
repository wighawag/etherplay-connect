<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import {Button} from '$lib/shadcn/ui/button/index.js';
	import {BIG} from './sizes';

	/**
	 * For a packaged app, whose sign-in opened in the default browser: the way to one of the user's
	 * others, on the same device. This page's own address is all it takes, since the answer goes back
	 * to the app from any of them. Only shown while the address is still the one the app opened.
	 */
	let status = $state<'idle' | 'copied' | 'failed'>('idle');

	async function copy() {
		try {
			await navigator.clipboard.writeText(location.href);
			status = 'copied';
		} catch (err) {
			console.error('could not copy the link', err);
			status = 'failed';
		}
	}
</script>

<div class="flex flex-col gap-2 text-center">
	<Button id="copy-link" variant="ghost" onclick={copy} class={BIG}>
		<CopyIcon />
		Copy link for another browser
	</Button>
	<p class="min-h-5 text-sm text-muted-foreground" aria-live="polite">
		{#if status === 'copied'}
			Copied. Open it in another browser on this device.
		{:else if status === 'failed'}
			Could not copy. Copy this page's address instead.
		{/if}
	</p>
</div>
