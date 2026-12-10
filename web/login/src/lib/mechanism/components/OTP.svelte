<script lang="ts">
	import ClipboardPasteIcon from '@lucide/svelte/icons/clipboard-paste';
	import {onMount} from 'svelte';
	import * as InputOTP from '$lib/shadcn/ui/input-otp/index.js';
	import {Button} from '$lib/shadcn/ui/button/index.js';

	/**
	 * The code entry. bits-ui's PinInput is ONE real `<input>` (autocomplete="one-time-code",
	 * inputmode="numeric") under six painted cells, so the platform's own paste, autofill and
	 * "code from Mail/Messages" suggestion all land in it whole, rather than one character per box.
	 *
	 * Most people copy the code from the email and paste it, so that path gets two affordances: the
	 * field is focused on arrival (Ctrl/Cmd+V or a long-press works at once), and a Paste button
	 * reads the clipboard directly where the browser allows it.
	 */

	export function clear() {
		value = '';
		inputRef?.focus();
	}

	interface Props {
		onAcknowledge: () => void;
		onCodeUpdated: (otpCode: string) => void;
		numCharacters?: number;
	}

	const {onAcknowledge, onCodeUpdated, numCharacters = 6}: Props = $props();

	let value = $state('');
	let inputRef: HTMLInputElement | null = $state(null);
	let canReadClipboard = $state(false);

	// Codes arrive formatted as "123 456" or "123-456" as often as not; keep the digits. MORE digits
	// than a code has means the clipboard holds something else (a whole email, a phone number), and
	// guessing which six is a wasted attempt, so that pastes nothing.
	function digitsOnly(text: string): string {
		const digits = text.replace(/\D/g, '');
		return digits.length > numCharacters ? '' : digits;
	}

	function onValueChange(next: string) {
		if (next) {
			onAcknowledge();
		}
	}

	function onComplete(code: string) {
		onCodeUpdated(code);
	}

	async function pasteFromClipboard() {
		try {
			const code = digitsOnly(await navigator.clipboard.readText());
			if (!code) {
				inputRef?.focus();
				return;
			}
			// Setting a full code fires bits-ui's onComplete, which submits it, EXCEPT when the field
			// was already full (it fires on the transition to full). Submit by hand only then, so one
			// paste is one submission without relying on the caller's debounce.
			const wasFull = value.length === numCharacters;
			value = code;
			onAcknowledge();
			if (code.length === numCharacters) {
				if (wasFull) {
					onCodeUpdated(code);
				}
			} else {
				inputRef?.focus();
			}
		} catch {
			// Refused or unsupported: the field is still there to paste into by hand.
			inputRef?.focus();
		}
	}

	onMount(() => {
		canReadClipboard = typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function';
		inputRef?.focus();
	});
</script>

<div class="flex flex-col items-stretch gap-3">
	<InputOTP.Root
		maxlength={numCharacters}
		bind:value
		bind:inputRef
		{onValueChange}
		{onComplete}
		pattern={'^\\d+$'}
		pasteTransformer={digitsOnly}
		aria-label="One-time code"
		class="w-full justify-center"
	>
		{#snippet children({cells})}
			<InputOTP.Group class="w-full gap-2">
				{#each cells as cell}
					<InputOTP.Slot
						{cell}
						class="h-14 min-w-0 flex-1 rounded-lg border text-2xl font-semibold tabular-nums first:rounded-lg last:rounded-lg"
					/>
				{/each}
			</InputOTP.Group>
		{/snippet}
	</InputOTP.Root>
	{#if canReadClipboard}
		<Button variant="ghost" onclick={pasteFromClipboard} class="self-center text-muted-foreground">
			<ClipboardPasteIcon />
			Paste code
		</Button>
	{/if}
</div>
