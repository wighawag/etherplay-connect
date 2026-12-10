<script lang="ts">
	import {Spinner} from '$lib/shadcn/ui/spinner/index.js';
	import Screen from './Screen.svelte';

	let {label = 'Please wait...'}: {label?: string} = $props();
</script>

<Screen center>
	<div class="flex flex-col items-center gap-4 text-muted-foreground">
		<Spinner class="size-8 text-primary" />
		<p class="text-sm">{label}</p>
	</div>
</Screen>
