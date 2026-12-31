<script lang="ts">
	import { themes } from './themes';
	import { theme, light, dark, coffee } from '$lib/paraglide/messages.js';
	import { applyTheme, chosenTheme } from '$lib/settings/theme.svelte';

	let { onChange = () => {} }: { onChange?: (name: string) => void } = $props();

	const themeMessages = new Map<string, string>([
		['light', light()],
		['dark', dark()],
		['coffee', coffee()],
		['cyberpunk', 'Cyberpunk'],
		['synthwave', 'Synthwave'],
		['retro', 'Retro'],
		['dracula', 'Dracula']
	]);

	$effect(() => {
		// The server sets data-theme from the cookie, which is there even without the local storage.
		const stored =
			window.localStorage.getItem('theme') ??
			document.documentElement.getAttribute('data-theme') ??
			'';
		if (themes.includes(stored)) {
			document.documentElement.setAttribute('data-theme', stored);
			chosenTheme.name = stored;
		}
	});

	function set_theme(event: Event) {
		const name = (event.target as HTMLSelectElement).value;
		if (applyTheme(name)) onChange(name);
	}
</script>

<select
	value={chosenTheme.name}
	data-choose-theme
	aria-label={theme()}
	class="select select-sm w-40"
	onchange={set_theme}
>
	<option value="" disabled={chosenTheme.name !== ''}>
		{theme()}
	</option>
	{#each themes as theme}
		<option value={theme} class="theme-controller capitalize">{themeMessages.get(theme)}</option>
	{/each}
</select>
