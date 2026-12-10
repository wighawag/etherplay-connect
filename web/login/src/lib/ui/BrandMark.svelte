<script lang="ts">
	// Etherplay's mark, the SAME file the popup uses as its favicon (`public/logo.svg`), so the two
	// cannot drift apart. Not the mark in `branding/`: that one is a proposal Etherplay has not
	// switched to yet. Its colours are fixed (amber bars, blue chevron) and read on both schemes.
	// Decorative (empty alt): it always sits beside the word "etherplay", which names it already.
	let {class: className}: {class?: string} = $props();
</script>

<img src="/logo.svg" alt="" class={className} draggable="false" />
