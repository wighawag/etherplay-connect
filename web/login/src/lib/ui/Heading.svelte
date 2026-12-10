<script lang="ts">
	import type {Component, Snippet} from 'svelte';
	import {cn} from '$lib/shadcn/utils.js';

	let {
		icon: Icon,
		title,
		tone = 'default',
		children,
	}: {
		icon?: Component<{class?: string}>;
		title: string;
		tone?: 'default' | 'destructive';
		children?: Snippet;
	} = $props();
</script>

<div class="flex flex-col gap-2">
	<div class="flex items-center gap-3">
		{#if Icon}
			<div
				class={cn(
					'flex size-10 shrink-0 items-center justify-center rounded-xl',
					tone === 'destructive' ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary',
				)}
			>
				<Icon class="size-5" />
			</div>
		{/if}
		<h1 class="text-2xl leading-tight font-semibold tracking-tight">{title}</h1>
	</div>
	{#if children}
		<div class="text-sm text-muted-foreground">{@render children()}</div>
	{/if}
</div>
