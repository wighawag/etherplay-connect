<script lang="ts">
	import KeyRoundIcon from '@lucide/svelte/icons/key-round';
	import ShieldExclamationIcon from '@lucide/svelte/icons/shield-exclamation-point';
	import ShieldBanIcon from '@lucide/svelte/icons/shield-ban';
	import UserRoundKeyIcon from '@lucide/svelte/icons/user-round-key';
	import {Button} from '$lib/shadcn/ui/button/index.js';
	import type {ApprovalUI} from './approval';
	import Heading from './ui/Heading.svelte';
	import {BIG} from './ui/sizes';
	import ContractAddress from './ui/ContractAddress.svelte';
	import {chainName} from './ui/chains';
	import {cn} from '$lib/shadcn/utils.js';

	/**
	 * What the site asked for, and what has been answered so far.
	 *
	 * ONE component used by all three mechanisms, rather than the same block written three times.
	 * This is the screen a user makes a security decision on, and three copies of it is three
	 * chances for one to say something the others do not.
	 */
	let {
		approval,
		cancel,
	}: {
		approval: ApprovalUI;
		cancel: (error?: any) => void;
	} = $props();
</script>

{#snippet origin(value: string)}
	<span class="font-medium break-words text-foreground">{value}</span>
{/snippet}

{#if approval.request}
	<div class="flex flex-col gap-6">
		{#if approval.blocking.length > 0}
			<!--
				A required permission was refused, so sign-in cannot complete. Said plainly, and
				attributed to the SITE rather than to this wallet, because it is the site that made
				it a condition of entry.
			-->
			<Heading icon={ShieldBanIcon} tone="destructive" title="Sign-in stopped">
				{@render origin(approval.request.windowOrigin)} will not let you in without permissions you declined.
			</Heading>
			<ul class="flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm text-muted-foreground">
				{#each approval.blocking as outcome}
					<li>
						{#if outcome.request.type === 'delegation'}
							acting for you at <ContractAddress
								address={outcome.request.contract}
								chainId={outcome.request.chainId}
							/> on {chainName(outcome.request.chainId)}
						{:else}
							something this wallet does not understand
						{/if}
					</li>
				{/each}
			</ul>
			<Button onclick={() => cancel()} id="permissions-return" type="submit" variant="secondary" class={BIG}>
				Return
			</Button>
		{:else if approval.access?.kind === 'blocked'}
			<!--
				NOT A PROMPT. This site asked for an account belonging to another one, and that origin has
				not said it accepts such requests, so there is nothing here for a user to weigh: a screen
				asking them to compare two domain names is not a decision they can make well, and it is
				the one this host can make for them. The app was already told, in a form it can act on.
			-->
			<Heading icon={ShieldBanIcon} tone="destructive" title="Not allowed">
				{@render origin(approval.request.windowOrigin)} cannot use your {@render origin(
					approval.request.signingOrigin,
				)} account.
			</Heading>
			<p class="text-sm text-muted-foreground">
				Only {approval.request.signingOrigin} can sign you in to that account. A site may act for you elsewhere only
				by registering its own delegate, which you approve at the contract and can withdraw at any time.
			</p>
			<Button onclick={() => cancel()} id="origin-blocked-return" type="submit" variant="secondary" class={BIG}>
				Return
			</Button>
		{:else if approval.access?.kind === 'ask' && !approval.accessGranted}
			{@const secondStep = approval.confirmationsGiven > 0}
			{#if !secondStep}
				<Heading icon={UserRoundKeyIcon} title="Access request">
					{@render origin(approval.request.windowOrigin)} is requesting access to account from {@render origin(
						approval.request.signingOrigin,
					)}
				</Heading>
				{#if approval.access.basis === 'named'}
					<p class="text-xs text-muted-foreground">
						{approval.request.signingOrigin} lists this site as one it accepts requests from.
					</p>
				{/if}
				<div class="flex flex-col gap-3">
					<Button onclick={approval.grantAccess} id="origin-accept" type="submit" class={BIG}>Accept</Button>
					<Button onclick={() => cancel()} id="origin-deny" type="submit" variant="destructive" class={BIG}>
						Deny
					</Button>
				</div>
			{:else}
				<!--
					THE SECOND STEP, asked only where nobody vouched for this site. It says what the first
					screen cannot: that the reason this is allowed to be asked at all is a blanket setting,
					not a relationship, so whether THIS site should have the account is a question only the
					person reading it can answer.
				-->
				<Heading icon={ShieldExclamationIcon} tone="destructive" title="Are you sure?">
					{#if approval.access.basis === 'wildcard'}
						{approval.request.signingOrigin} accepts requests from ANY site, so nobody has vouched for {@render origin(
							approval.request.windowOrigin,
						)} in particular.
					{:else}
						{@render origin(approval.request.windowOrigin)} is a page running on your own machine, admitted by a
						development setting of this wallet rather than by {approval.request.signingOrigin}.
					{/if}
				</Heading>
				<p class="text-xs text-muted-foreground">
					It will be able to act as you at {approval.request.signingOrigin}. Continue only if you know what this
					site is.
				</p>
				<!--
					CANCEL FIRST, and that is the point of the second screen rather than a detail of it. The
					Accept of the previous screen sits at the top, so a confirm in the same place is one
					double-click away from being no confirmation at all: what stops that must be the layout,
					not the user's reflexes. The proceed control also stops being the primary one here.
				-->
				<div class="flex flex-col gap-3">
					<Button onclick={() => cancel()} id="origin-deny-confirm" type="submit" class={BIG}>Cancel</Button>
					<Button
						onclick={approval.grantAccess}
						id="origin-accept-confirm"
						type="submit"
						variant="destructive"
						class={cn(BIG, 'h-auto min-h-12 whitespace-normal')}
					>
						Give it my {approval.request.signingOrigin} account
					</Button>
				</div>
			{/if}
		{:else if approval.pending.length > 0}
			{@const request = approval.pending[0]}
			<!--
				One at a time, and deliberately: a list of checkboxes with a single Accept is a list
				nobody reads. Each grant is its own decision because each grant is separately
				refusable, and refusing one does not refuse the others.
			-->
			<!--
				WHICH ACCOUNT, said again when the asking site is not the account's own. The access screen
				named it, but that was one tap ago, and a grant read without it reads as being for this
				site's account rather than for the other one's.
			-->
			<Heading icon={KeyRoundIcon} title="Permission request">
				{#if approval.request.windowOrigin !== approval.request.signingOrigin}
					{@render origin(approval.request.windowOrigin)} is asking for the following, on your {@render origin(
						approval.request.signingOrigin,
					)} account:
				{:else}
					{@render origin(approval.request.windowOrigin)} is asking for:
				{/if}
			</Heading>

			<div class="flex flex-col gap-2 rounded-lg border bg-card p-4">
				{#if request.type === 'delegation'}
					<p class="text-sm">
						Permission to act in your name onchain, at one contract: <ContractAddress address={request.contract} chainId={request.chainId} /> on
						{chainName(request.chainId)}.
					</p>
					<p class="text-xs text-muted-foreground">
						It cannot act for you anywhere else, and you can withdraw this at that contract at any time.
					</p>
				{:else}
					<!--
						Never dropped, always shown. An app and a host that disagree about what was granted
						is the failure this case exists to prevent, so it is visible and it is refused.
					-->
					<p class="text-sm">
						Something this wallet does not understand: <code>{request.requestedType}</code>.
					</p>
					<p class="text-xs text-muted-foreground">
						This site may be newer than this wallet. Allowing it is not possible, since there is nothing here that
						knows what it means.
					</p>
				{/if}

				{#if request.required}
					<p class="text-xs font-medium text-destructive">
						{approval.request.windowOrigin} will not let you in without this.
					</p>
				{/if}
			</div>

			<div class="flex flex-col gap-3">
				{#if request.type === 'delegation'}
					<Button onclick={() => approval.grant(request)} id="permission-allow" type="submit" class={BIG}>
						Allow
					</Button>
				{/if}
				<Button
					onclick={() => approval.deny(request)}
					id="permission-deny"
					type="submit"
					variant="destructive"
					class={BIG}
				>
					{request.type === 'delegation' ? 'Not this one' : 'Continue without it'}
				</Button>
			</div>
		{/if}
	</div>
{/if}

<style>
	code {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.95em;
	}
</style>
