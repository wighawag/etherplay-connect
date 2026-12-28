<script lang="ts">
	import MailIcon from '@lucide/svelte/icons/mail';
	import MailCheckIcon from '@lucide/svelte/icons/mail-check';
	import type {AuthProvider} from '@etherplay/connect-core';
	import {Button} from '$lib/shadcn/ui/button/index.js';
	import {Input} from '$lib/shadcn/ui/input/index.js';
	import {Label} from '$lib/shadcn/ui/label/index.js';
	import type {ApprovalUI} from '../approval';
	import AfterSignIn from '../ui/AfterSignIn.svelte';
	import Heading from '../ui/Heading.svelte';
	import CopyLink from '../ui/CopyLink.svelte';
	import Screen from '../ui/Screen.svelte';
	import {BIG} from '../ui/sizes';
	import Waiting from '../ui/Waiting.svelte';
	import {debounce} from '../utils';
	import OTP from './components/OTP.svelte';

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
		goingToRedirect?: boolean;
		continueAfterLogin?: () => void;
		cancel: (error?: {message: string; cause?: any}) => void;
		/** this page was opened by a packaged app, whose user may prefer another browser */
		canCopyLink?: boolean;
	} = $props();

	let otp: OTP | undefined = $state(undefined);
	let email = $state('');
	let submitting = $state(false);

	async function _submitOTP(text: string) {
		// TODO test
		try {
			await authProvider.provideOTP(text);
		} catch (error) {
			otp?.clear();
			return;
		}
	}
	export const submitOTP = debounce(_submitOTP, 500);

	async function onEmailChosen(ev: Event) {
		ev.preventDefault();
		submitting = true;
		try {
			await loginViaEmail(email);
		} finally {
			submitting = false;
		}
	}

	async function loginViaEmail(email: string, mode: 'otp' = 'otp') {
		await authProvider.connect({
			type: 'email',
			email,
			mode,
		});
	}
</script>

{#if $authProvider.step === 'Initialising' || $authProvider.step === 'Initialised' || $authProvider.step === 'InitialisingMechanism' || $authProvider.step === 'MechanismToChoose' || $authProvider.step === 'MechanismChosen' || $authProvider.step == 'Idle'}
	<Waiting />
{:else if $authProvider.step === 'EmailToProvide'}
	<Screen>
		<Heading icon={MailIcon} title="Sign in with email">We'll send you a 6-digit code.</Heading>
		<form onsubmit={onEmailChosen} class="flex flex-col gap-4">
			<div class="flex flex-col gap-2">
				<Label for="email">Email address</Label>
				<!-- svelte-ignore a11y_autofocus -->
				<Input
					id="email"
					type="email"
					name="email"
					placeholder="conan@catacombs.world"
					autocomplete="email"
					required
					autofocus
					bind:value={email}
					class="h-12 text-base"
				/>
			</div>
			<Button id="login-submit" type="submit" disabled={submitting} class={BIG}>Continue</Button>
		</form>
		{#if canCopyLink}
			<CopyLink />
		{/if}
	</Screen>
	<!-- TODO -->
	<!-- {:else if $alchemy.step === 'WaitingForMagicLinkVerification'}
		<p>You should shortly receive an email containing a link to click.</p>
		<p style="font-size: 1rem">You can also paste that link here:</p>
		<fieldset>
			<input autocomplete="off" bind:value={bundleURL} type="text" />
			<button onclick={injectBundle} id="bundle-inject" type="submit">proceed</button>
		</fieldset> -->
{:else if $authProvider.step === 'WaitingForOTP'}
	<Screen>
		<Heading icon={MailCheckIcon} title="Check your email">
			Paste the code we sent to <span class="font-medium break-words text-foreground"
				>{$authProvider.mechanism.email}</span
			>.
		</Heading>
		<!-- TODO -->
		<!-- <OTP bind:this={otp} onAcknowledge={() => alchemy.acknowledgeError()} onCodeUpdated={submitOTP} /> -->
		<OTP bind:this={otp} onAcknowledge={() => {}} onCodeUpdated={submitOTP} />
	</Screen>
{:else if $authProvider.step === 'VerifyingOTP'}
	<Waiting label="Verifying code..." />
{:else if $authProvider.step === 'GeneratingAccount'}
	<Waiting label="Email verified, setting up your account..." />
{:else if $authProvider.step === 'SignedIn'}
	<AfterSignIn {approval} {continueAfterLogin} {goingToRedirect} {cancel} />
{/if}
