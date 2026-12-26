<script lang="ts">
	import { back, privacy_policy, title } from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import NoticeEn from '$lib/privacy/NoticeEn.svelte';
	import NoticeHu from '$lib/privacy/NoticeHu.svelte';

	const Notice = $derived(languageTag() === 'hu' ? NoticeHu : NoticeEn);
</script>

<svelte:head>
	<title>{title({ page: privacy_policy() })}</title>
</svelte:head>

<main class="mx-auto max-w-2xl px-4 pt-14 pb-24">
	<nav class="mb-4 flex justify-between">
		<a class="link" href="/">{back()}</a>
		{#if languageTag() === 'hu'}
			<a class="link" href="/privacy" hreflang="en" lang="en">English</a>
		{:else}
			<a class="link" href="/privacy" hreflang="hu" lang="hu">Magyar</a>
		{/if}
	</nav>
	<article class="bg-base-100 rounded-box notice p-4 shadow-sm sm:p-6">
		<Notice />
	</article>
</main>

<style>
	.notice :global(h1) {
		font-size: 1.5rem;
		font-weight: 700;
	}
	.notice :global(h2) {
		margin-top: 1.5rem;
		font-size: 1.125rem;
		font-weight: 700;
	}
	.notice :global(p),
	.notice :global(ul) {
		margin-top: 0.5rem;
	}
	.notice :global(ul) {
		list-style: disc;
		padding-left: 1.25rem;
	}
	.notice :global(a) {
		text-decoration: underline;
		overflow-wrap: anywhere;
	}
</style>
