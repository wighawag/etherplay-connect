<script lang="ts">
	import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
	import {Button} from '$lib/shadcn/ui/button/index.js';
	import type {ApprovalUI} from '../approval';
	import Permissions from '../Permissions.svelte';
	import Heading from './Heading.svelte';
	import Screen from './Screen.svelte';
	import Waiting from './Waiting.svelte';
	import {BIG} from './sizes';

	/**
	 * What every mechanism shows once `SignedIn` is reached. One component rather than the same
	 * block in Email, OAuth and Mnemonic, for the reason Permissions is one component: three copies
	 * of the screen a security decision is made on are three chances for one to say something else.
	 */
	let {
		approval,
		continueAfterLogin,
		goingToRedirect,
		cancel,
	}: {
		approval: ApprovalUI;
		continueAfterLogin?: () => void;
		goingToRedirect?: boolean;
		cancel: (error?: {message: string; cause?: any}) => void;
	} = $props();
</script>

<!--
	Approval is enforced by WITHHOLDING THE RESULT: while anything is unsettled the opener receives
	nothing, so this branch is not a courtesy screen, it is the gate.
-->
{#if !approval.complete}
	<Screen>
		<Permissions {approval} {cancel} />
	</Screen>
{:else if continueAfterLogin}
	<Screen>
		<Heading icon={CircleCheckIcon} title="You're signed in" />
		<Button onclick={continueAfterLogin} id="continue-submit" type="submit" class={BIG}>
			Continue
		</Button>
	</Screen>
{:else if goingToRedirect}
	<!-- TODO timeout-->
	<Waiting />
{:else}
	<Screen>
		<Heading icon={TriangleAlertIcon} tone="destructive" title="Could not sign you in">
			The redirection back to the site failed.
		</Heading>
		<Button onclick={() => cancel()} variant="secondary" class={BIG}>Return</Button>
	</Screen>
{/if}
