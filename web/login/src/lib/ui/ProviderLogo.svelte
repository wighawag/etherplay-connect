<script lang="ts">
	import type {OauthMechanism} from '@etherplay/connect-core';
	import {nameOfProvider} from './provider-name';

	let {provider, animated = false}: {provider: OauthMechanism['provider']; animated?: boolean} = $props();
</script>

<div class="flex size-24 items-center justify-center rounded-3xl border bg-card p-5 shadow-sm">
	{#if provider.id === 'google'}
		<img src="/google_logo.png" alt="Google Logo" class="size-full object-contain" class:animate-pulse={animated} />
	{:else if provider.id === 'facebook'}
		<img
			src="/Facebook_Logo_Primary.png"
			alt="Facebook Logo"
			class="size-full object-contain"
			class:animate-pulse={animated}
		/>
	{:else if 'connection' in provider && provider.connection === 'twitter'}
		<picture class="size-full">
			<source srcset="/x-logo-white.png" media="(prefers-color-scheme: dark)" />
			<img alt="X Logo" src="/x-logo-black.png" class="size-full object-contain" class:animate-pulse={animated} />
		</picture>
	{:else}
		<span class="text-center text-sm font-medium break-all">{nameOfProvider(provider)}</span>
	{/if}
</div>
