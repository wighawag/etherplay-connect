<script lang="ts">
	import type {AuthProvider, OauthMechanism} from '@etherplay/connect-core';
	import {Button} from '$lib/shadcn/ui/button/index.js';
	import {Spinner} from '$lib/shadcn/ui/spinner/index.js';
	import type {ApprovalUI} from '../approval';
	import AfterSignIn from '../ui/AfterSignIn.svelte';
	import ProviderLogo from '../ui/ProviderLogo.svelte';
	import {nameOfProvider} from '../ui/provider-name';
	import Screen from '../ui/Screen.svelte';
	import {BIG} from '../ui/sizes';

	let {
		authProvider,
		approval,
		continueAfterLogin,
		goingToRedirect,
		cancel,
	}: {
		authProvider: AuthProvider;
		approval: ApprovalUI;
		continueAfterLogin?: () => void;
		goingToRedirect?: boolean;
		cancel: (error?: {message: string; cause?: any}) => void;
	} = $props();

	let provider: OauthMechanism['provider'] = $derived(
		'mechanism' in $authProvider && $authProvider.mechanism.type === 'oauth'
			? $authProvider.mechanism.provider
			: ({id: 'auth0', connection: 'unknown'} as const), // TODO ?
	);

	let providerName = $derived(nameOfProvider(provider));
</script>

{#snippet logo(animated: boolean)}
	<div class="flex flex-col items-center gap-5">
		<ProviderLogo {provider} {animated} />
		{#if animated}
			<div class="flex items-center gap-2 text-sm text-muted-foreground">
				<Spinner />
				<span>Connecting to {providerName}...</span>
			</div>
		{/if}
	</div>
{/snippet}

{#if $authProvider.step === 'Idle' || $authProvider.step === 'Initialising' || $authProvider.step === 'Initialised' || $authProvider.step === 'InitialisingMechanism' || $authProvider.step === 'MechanismToChoose' || $authProvider.step === 'MechanismChosen' || $authProvider.step === 'GeneratingAccount' || $authProvider.step === 'WaitingForOAuthResponse' || $authProvider.step === 'InitializingOAuthPopup'}
	<Screen center>
		<!-- nothing is being waited for once it failed: the banner says why -->
		{@render logo(!$authProvider.error)}
	</Screen>
{:else if $authProvider.step === 'ConfirmOAuth'}
	<Screen center>
		{@render logo(false)}
		<div class="flex flex-col gap-2 text-center">
			<h1 class="text-2xl font-semibold tracking-tight">Sign in with {providerName}</h1>
			<p class="text-sm text-muted-foreground">You will be asked to sign in on a {providerName} window.</p>
		</div>
		<Button onclick={() => authProvider.connect({type: 'oauth', provider, usePopup: true})} type="submit" class={BIG}>
			Continue
		</Button>
	</Screen>
{:else if $authProvider.step === 'SignedIn'}
	<AfterSignIn {approval} {continueAfterLogin} {goingToRedirect} {cancel} />
{/if}
