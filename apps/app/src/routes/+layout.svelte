<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import { i18n } from '$lib/i18n';
	import { ParaglideJS } from '@inlang/paraglide-sveltekit';
	import CookieNote from '$lib/cookiesAlert.svelte';
	import ThemeButton from '$lib/ThemeSelect.svelte';

	let { data, children } = $props();

	/** The browser may bring back a page as it was, also after logging out. */
	function restored(event: PageTransitionEvent) {
		if (!event.persisted || !data.loggedIn) return;
		document.documentElement.style.visibility = 'hidden';
		location.reload();
	}
</script>

<svelte:window onpageshow={restored} />

<ParaglideJS {i18n}>
	{@render children()}
	<!-- Logged in users have these in the settings. -->
	{#if !data.loggedIn}
		<div class="absolute top-2 right-2 z-10">
			<ThemeButton />
		</div>
	{/if}
	<CookieNote
		aboveTabs={page.route.id?.startsWith('/(app)')}
		besideContent={page.route.id?.startsWith('/login')}
	/>
</ParaglideJS>
