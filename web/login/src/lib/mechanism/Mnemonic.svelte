<script lang="ts">
	import VenetianMaskIcon from '@lucide/svelte/icons/venetian-mask';
	import type {AuthProvider} from '@etherplay/connect-core';
	import {Button} from '$lib/shadcn/ui/button/index.js';
	import type {ApprovalUI} from '../approval';
	import AfterSignIn from '../ui/AfterSignIn.svelte';
	import Heading from '../ui/Heading.svelte';
	import CopyLink from '../ui/CopyLink.svelte';
	import Screen from '../ui/Screen.svelte';
	import Waiting from '../ui/Waiting.svelte';

	let {
		authProvider,
		approval,
		continueAfterLogin,
		goingToRedirect,
		cancel,
		canCopyLink = false,
	}: {
		authProvider: AuthProvider;
		approval: ApprovalUI;
		continueAfterLogin?: () => void;
		goingToRedirect?: boolean;
		cancel: (error?: {message: string; cause?: any}) => void;
		/** this page was opened by a packaged app, whose user may prefer another browser */
		canCopyLink?: boolean;
	} = $props();

	async function pickAccount(index: number) {
		await authProvider.provideMnemonicIndex(index);
	}
</script>

<!-- Do not add link as this would disturb the flow -->
{#if $authProvider.step === 'Idle' || $authProvider.step === 'Initialising' || $authProvider.step === 'Initialised' || $authProvider.step === 'InitialisingMechanism' || $authProvider.step === 'MechanismToChoose' || $authProvider.step === 'MechanismChosen' || $authProvider.step === 'GeneratingAccount'}
	<Waiting />
{:else if $authProvider.step === 'MnemonicIndexToProvide'}
	<Screen>
		<Heading icon={VenetianMaskIcon} title="Pick an account">Choose which account to sign in with.</Heading>
		<div class="grid grid-cols-3 gap-3">
			{#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as i}
				<Button
					onclick={() => pickAccount(i)}
					id={`account-${i}`}
					variant="outline"
					class="aspect-square h-auto text-2xl font-semibold tabular-nums"
				>
					{i}
				</Button>
			{/each}
		</div>
		{#if canCopyLink}
			<CopyLink />
		{/if}
	</Screen>
{:else if $authProvider.step === 'SignedIn'}
	<AfterSignIn {approval} {continueAfterLogin} {goingToRedirect} {cancel} />
{/if}
