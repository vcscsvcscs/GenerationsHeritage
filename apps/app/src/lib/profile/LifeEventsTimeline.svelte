<script lang="ts">
	import { onMount } from 'svelte';
	import { mdiPlus } from '@mdi/js';
	import { getApp } from '$lib/app/state.svelte';
	import EventSummary from '$lib/events/EventSummary.svelte';
	import Icon from '$lib/Icon.svelte';
	import { add_life_event, life_events, no_life_events } from '$lib/paraglide/messages';
	import { errorMessage } from '$lib/recipe/errors';

	let { personId }: { personId: number } = $props();

	const app = getApp();
	const events = $derived(app.events.of(personId));

	onMount(() => void app.events.load([personId], true));
</script>

<section class="flex flex-col gap-2">
	<div class="divider">{life_events()}</div>
	{#if app.events.failure !== null}
		<div class="alert alert-error alert-soft py-2 text-sm" role="alert">
			{errorMessage(app.events.failure)}
		</div>
	{:else if events.length === 0}
		<p class="text-center text-sm opacity-60">
			{#if app.events.loading > 0}
				<span class="loading loading-spinner loading-sm"></span>
			{:else}
				{no_life_events()}
			{/if}
		</p>
	{/if}
	{#each events as event (event.id)}
		<EventSummary {event} onclick={() => app.openEvent(event)} />
	{/each}
	{#if app.family.manages(personId)}
		<button
			type="button"
			class="btn btn-primary btn-sm self-center"
			onclick={() => (app.editing = { personId })}
		>
			<Icon path={mdiPlus} />
			{add_life_event()}
		</button>
	{/if}
</section>
