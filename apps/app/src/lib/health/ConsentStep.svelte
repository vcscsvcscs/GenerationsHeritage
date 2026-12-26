<script lang="ts">
	import { tick } from 'svelte';
	import { getApp } from '$lib/app/state.svelte';
	import {
		health_consent_again,
		health_consent_checkbox,
		health_consent_intro,
		health_consent_relatives,
		health_consent_what,
		health_consent_who,
		health_consent_why,
		health_consent_withdraw,
		read_privacy_notice
	} from '$lib/paraglide/messages';

	const app = getApp();

	/** It replaces what had the focus, and is read from its beginning. */
	const focus = (element: HTMLElement) => void tick().then(() => element.focus());
</script>

<div class="flex flex-col gap-2" tabindex="-1" use:focus>
	{#if app.health.askedAgain}
		<p class="alert alert-warning alert-soft" role="alert">{health_consent_again()}</p>
	{/if}
	<p>{health_consent_intro()}</p>
</div>
<ul class="flex list-disc flex-col gap-2 pl-5 text-sm">
	<li>{health_consent_what()}</li>
	<li>{health_consent_why()}</li>
	<li>{health_consent_who()}</li>
	<li>{health_consent_relatives()}</li>
	<li>{health_consent_withdraw()}</li>
</ul>
<a class="link text-sm" href="/privacy" target="_blank">{read_privacy_notice()}</a>
<label class="bg-base-200 rounded-box flex items-start gap-3 p-3">
	<input type="checkbox" class="checkbox checkbox-sm mt-0.5" bind:checked={app.health.accepted} />
	<span>{health_consent_checkbox()}</span>
</label>
