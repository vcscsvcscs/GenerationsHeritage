<script lang="ts">
	import { onMount } from 'svelte';
	import { mdiFilterVariant, mdiPlus } from '@mdi/js';
	import { getApp } from '$lib/app/state.svelte';
	import Dialog from '$lib/Dialog.svelte';
	import EventSummary from '$lib/events/EventSummary.svelte';
	import type { LifeEvent } from '$lib/events/model';
	import Icon from '$lib/Icon.svelte';
	import {
		add_life_event,
		map as mapLabel,
		people_and_filters,
		places_here,
		title
	} from '$lib/paraglide/messages';
	import {
		activeFilters,
		defaultFilters,
		filterEvents,
		loadMapState,
		saveMapState,
		type MapState
	} from '$lib/map/filters';
	import Globe from '$lib/map/Globe.svelte';
	import MapPanel from '$lib/map/MapPanel.svelte';
	import { eventPoints, personColors, travelLines } from '$lib/map/toGeoJson';

	const app = getApp();
	let selection: MapState = $state.raw({
		people: [app.userId],
		focus: app.userId,
		filters: defaultFilters()
	});
	let panelOpen = $state(false);
	let globe: Globe;
	/** Events at the place that was clicked, when there are several. */
	let here: string[] = $state.raw([]);

	const colors = $derived(personColors(selection.people));
	const events = $derived(filterEvents(app.events.all, selection.people, selection.filters));
	const data = $derived({ points: eventPoints(events, colors), lines: travelLines(events) });
	const eventsHere = $derived(app.events.all.filter((event) => here.includes(event.id)));

	onMount(() => {
		selection = loadMapState(app.userId, (id) => app.family.person(id) !== undefined);
		// Others may have changed events since they were loaded.
		void app.events.load(selection.people, true);
	});

	function change(next: MapState) {
		selection = next;
		saveMapState(next);
		void app.events.load(next.people);
	}

	function select(ids: string[]) {
		const found = app.events.all.filter((event) => ids.includes(event.id));
		if (found.length === 1) app.openEvent(found[0]);
		else here = ids;
	}

	function open(event: LifeEvent) {
		panelOpen = false;
		here = [];
		globe.show(eventPoints([event], colors).features.map((f) => f.geometry.coordinates));
		app.openEvent(event);
	}
</script>

<svelte:head>
	<title>{title({ page: mapLabel() })}</title>
</svelte:head>

{#snippet panel()}
	<MapPanel {selection} {events} {colors} onChange={change} onOpen={open} />
{/snippet}

<div class="relative h-full w-full">
	<Globe bind:this={globe} {data} onSelect={select} />

	<div class="absolute top-14 left-2 flex items-center gap-2 xl:hidden">
		<button type="button" class="btn shadow" onclick={() => (panelOpen = true)}>
			<Icon path={mdiFilterVariant} label={people_and_filters()} />
			<span class="badge badge-primary badge-sm">
				{selection.people.length}{activeFilters(selection.filters) > 0 ? '*' : ''}
			</span>
		</button>
		<button
			type="button"
			class="btn btn-square btn-primary shadow"
			aria-label={add_life_event()}
			onclick={() => (app.editing = { personId: app.userId })}
		>
			<Icon path={mdiPlus} />
		</button>
	</div>

	<aside
		class="bg-base-100 rounded-box absolute top-2 bottom-8 left-2 hidden w-80 flex-col gap-3 overflow-y-auto p-4 shadow-lg xl:flex"
		aria-label={people_and_filters()}
	>
		<button
			type="button"
			class="btn btn-primary btn-sm"
			onclick={() => (app.editing = { personId: app.userId })}
		>
			<Icon path={mdiPlus} />
			{add_life_event()}
		</button>
		{@render panel()}
	</aside>
</div>

{#if panelOpen}
	<Dialog title={people_and_filters()} onClose={() => (panelOpen = false)}>
		{@render panel()}
	</Dialog>
{/if}

{#if eventsHere.length > 0}
	<Dialog title={places_here({ count: eventsHere.length })} onClose={() => (here = [])}>
		{#each eventsHere as event (event.id)}
			<EventSummary {event} onclick={() => app.openEvent(event)} />
		{/each}
	</Dialog>
{/if}
