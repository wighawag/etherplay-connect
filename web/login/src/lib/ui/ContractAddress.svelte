<script lang="ts">
	import CheckIcon from '@lucide/svelte/icons/check';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import * as Popover from '$lib/shadcn/ui/popover/index.js';
	import {Button} from '$lib/shadcn/ui/button/index.js';
	import {getAddress} from 'viem';
	import {chainName, shortAddress} from './chains';

	/**
	 * A contract as it appears in a permission: short in the sentence, complete on demand.
	 *
	 * The short form is what a person reads, and it is also the form that two different contracts can
	 * share, so the full address is one hover (or one tap, on a phone, where there is no hover) away
	 * rather than hidden. It opens IN the popup and links nowhere: leaving this window mid-decision is
	 * exactly what the flow must not invite.
	 */
	let {address, chainId}: {address: string; chainId: number} = $props();

	// EIP-55 checksummed for display: the mixed case is what lets a person compare it against another
	// source character by character, and a typo in it shows up as a different checksum.
	let display = $derived.by(() => {
		try {
			return getAddress(address);
		} catch {
			return address;
		}
	});

	let copied = $state(false);

	async function copy() {
		try {
			await navigator.clipboard.writeText(display);
			copied = true;
			setTimeout(() => (copied = false), 1500);
		} catch {
			// Refused: the address is selectable text right above, so nothing is lost.
		}
	}
</script>

<Popover.Root>
	<Popover.Trigger
		openOnHover
		openDelay={150}
		class="cursor-help font-mono text-[0.95em] underline decoration-dotted underline-offset-4 hover:decoration-solid focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
	>
		{shortAddress(display)}
	</Popover.Trigger>
	<Popover.Content class="w-[min(20rem,calc(100vw-1.5rem))]" collisionPadding={12}>
		<div class="flex flex-col gap-1">
			<span class="text-xs text-muted-foreground">Contract</span>
			<code class="font-mono text-[0.7rem] break-all select-all">{display}</code>
		</div>
		<div class="flex flex-col gap-1">
			<span class="text-xs text-muted-foreground">Network</span>
			<span class="text-sm">{chainName(chainId)} <span class="text-muted-foreground">(chain id {chainId})</span></span>
		</div>
		<Button variant="outline" size="sm" onclick={copy} class="self-start">
			{#if copied}
				<CheckIcon /> Copied
			{:else}
				<CopyIcon /> Copy address
			{/if}
		</Button>
	</Popover.Content>
</Popover.Root>
