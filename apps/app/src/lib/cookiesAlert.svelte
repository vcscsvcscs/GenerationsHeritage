<script lang="ts">
	import { onMount } from 'svelte';
	import { close, cookie_note, privacy_policy } from '$lib/paraglide/messages';

	let {
		aboveTabs = false,
		besideContent = false
	}: {
		aboveTabs?: boolean;
		/** On a wide screen the page has nothing to read where the note is. */
		besideContent?: boolean;
	} = $props();

	const KEY = 'cookie-note-dismissed';
	let visible = $state(false);
	let height = $state(0);

	onMount(() => {
		visible = window.localStorage.getItem(KEY) === null;
	});

	function dismiss() {
		window.localStorage.setItem(KEY, 'true');
		visible = false;
	}
</script>

{#if visible}
	<!-- Room to scroll the end of the page out from under the note. -->
	{#if !aboveTabs}
		<div class={{ 'lg:hidden': besideContent }} style="height: {height + 16}px"></div>
	{/if}
	<aside
		bind:offsetHeight={height}
		class="bg-base-100 border-base-300 rounded-box fixed right-2 left-2 z-20 flex items-center gap-3 border p-3 text-sm shadow-lg sm:left-auto sm:max-w-md {aboveTabs
			? 'bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-2'
			: 'bottom-2'}"
	>
		<p class="flex-1">
			{cookie_note()}
			<a class="link" href="/privacy">{privacy_policy()}</a>
		</p>
		<button type="button" class="btn btn-sm" onclick={dismiss}>{close()}</button>
	</aside>
{/if}
