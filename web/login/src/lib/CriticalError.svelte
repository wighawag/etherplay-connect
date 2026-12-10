<script lang="ts">
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
	import {Button} from '$lib/shadcn/ui/button/index.js';
	import Heading from './ui/Heading.svelte';
	import Screen from './ui/Screen.svelte';
	import {BIG} from './ui/sizes';

	interface Props {
		errors: {message: string; canClose: boolean}[];
	}
	let {errors}: Props = $props();

	let canClose = $derived(errors.reduce((prev, curr) => prev && curr.canClose, true));
</script>

<Screen>
	<Heading icon={TriangleAlertIcon} tone="destructive" title="Something went wrong" />
	<div class="flex flex-col gap-2 rounded-lg border bg-card p-4 text-sm">
		{#each errors as { message }}
			<p class="break-words">{message}</p>
		{/each}
	</div>
	<Button
		variant="secondary"
		class={BIG}
		onclick={() => {
			if (canClose) {
				window.close();
			} else {
				window.history.back();
			}
		}}>Return</Button
	>
</Screen>
