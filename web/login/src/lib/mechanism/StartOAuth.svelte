<script lang="ts">
	import type {OauthMechanism} from '@etherplay/connect-core';
	import {Button} from '$lib/shadcn/ui/button/index.js';
	import CopyLink from '../ui/CopyLink.svelte';
	import {nameOfProvider} from '../ui/provider-name';
	import ProviderLogo from '../ui/ProviderLogo.svelte';
	import Screen from '../ui/Screen.svelte';
	import {BIG} from '../ui/sizes';

	let {provider, start}: {provider: OauthMechanism['provider']; start: () => void} = $props();
	let name = $derived(nameOfProvider(provider));
</script>

<Screen center>
	<div class="flex flex-col items-center gap-5">
		<ProviderLogo {provider} />
	</div>
	<div class="flex flex-col gap-2 text-center">
		<h1 class="text-2xl font-semibold tracking-tight">Sign in with {name}</h1>
		<p class="text-sm text-muted-foreground">You will go back to the app afterwards.</p>
	</div>
	<div class="flex flex-col gap-3">
		<Button id="oauth-continue" onclick={start} class={BIG}>Continue with {name}</Button>
		<CopyLink />
	</div>
</Screen>
