<script lang="ts">
	import { getApp } from '$lib/app/state.svelte';
	import { isReversed } from '$lib/events/dates';
	import EventSummary from '$lib/events/EventSummary.svelte';
	import { EVENT_TYPES, IMPORTANCES, TRANSPORTS, keys, type LifeEvent } from '$lib/events/model';
	import PartialDateInput from '$lib/events/PartialDateInput.svelte';
	import PersonPicker from '$lib/family/PersonPicker.svelte';
	import Icon from '$lib/Icon.svelte';
	import {
		ancestors,
		clear_selection,
		close_family,
		date_from,
		date_to,
		descendants,
		end_before_start,
		event_type,
		events_on_map,
		filters as filtersLabel,
		focus_person,
		importance,
		include_undated,
		legend,
		map_privacy,
		me,
		no_events_found,
		no_location,
		no_people_selected,
		remove,
		reset_filters,
		select_people,
		select_self,
		shared_event
	} from '$lib/paraglide/messages';
	import { errorMessage } from '$lib/recipe/errors';
	import { personName } from '$lib/recipe/model';
	import { presetIds, toggleGroup, type Preset } from './familySelection';
	import { activeFilters, defaultFilters, type Filters, type MapState } from './filters';
	import { SHARED_COLOR } from './toGeoJson';

	let {
		selection,
		events,
		colors,
		onChange,
		onOpen
	}: {
		selection: MapState;
		/** The events that match the selection. */
		events: LifeEvent[];
		colors: Map<number, string>;
		onChange: (selection: MapState) => void;
		onOpen: (event: LifeEvent) => void;
	} = $props();

	const app = getApp();
	const { family } = app;
	const filters = $derived(selection.filters);
	const usedTransports = $derived(
		keys(TRANSPORTS).filter((mode) =>
			events.some((event) => event.stops?.some((stop, i) => i > 0 && stop.transport === mode))
		)
	);
	const hasPlace = (event: LifeEvent) =>
		!!event.location || !!event.stops?.some((stop) => stop.location);

	const presets: { preset: Preset; label: () => string }[] = [
		{ preset: 'self', label: select_self },
		{ preset: 'close', label: close_family },
		{ preset: 'ancestors', label: ancestors },
		{ preset: 'descendants', label: descendants }
	];
	const groups = $derived(
		presets.map(({ preset, label }) => ({
			label,
			ids: presetIds(family.kin, preset, selection.focus).filter((id) => family.person(id))
		}))
	);

	const setPeople = (people: number[]) => onChange({ ...selection, people });
	const setFilters = (changes: Partial<Filters>) =>
		onChange({ ...selection, filters: { ...filters, ...changes } });
	const toggle = <T,>(items: T[], item: T) =>
		items.includes(item) ? items.filter((i) => i !== item) : [...items, item];
	const nameOf = (id: number) => (id === family.userId ? me() : personName(family.person(id)));
</script>

<section class="flex flex-col gap-2">
	<h4 class="font-bold">{select_people()}</h4>
	<label class="flex flex-col gap-1">
		<span class="text-sm">{focus_person()}</span>
		<select
			class="select select-bordered w-full"
			value={selection.focus}
			onchange={(e) => onChange({ ...selection, focus: Number(e.currentTarget.value) })}
		>
			{#each family.people as person (person.id)}
				<option value={person.id}>
					{personName(person)}{person.id === family.userId ? ` (${me()})` : ''}
				</option>
			{/each}
		</select>
	</label>
	<div class="flex flex-wrap gap-2">
		{#each groups as { label, ids } (label)}
			{@const active = ids.length > 0 && ids.every((id) => selection.people.includes(id))}
			<button
				type="button"
				class="btn btn-sm {active ? 'btn-primary' : ''}"
				aria-pressed={active}
				disabled={ids.length === 0}
				onclick={() => setPeople(toggleGroup(selection.people, ids))}
			>
				{label()}
				<span class="opacity-60">{ids.length}</span>
			</button>
		{/each}
	</div>
	<PersonPicker selected={selection.people} onChange={setPeople} />
	{#if selection.people.length > 0}
		<div class="flex flex-wrap items-center gap-1">
			{#each selection.people as id (id)}
				<button
					type="button"
					class="badge badge-ghost h-7 cursor-pointer gap-1"
					aria-label="{remove()}: {nameOf(id)}"
					onclick={() => setPeople(selection.people.filter((other) => other !== id))}
				>
					<span class="h-3 w-3 rounded-full" style:background-color={colors.get(id)}></span>
					{nameOf(id)} &#10005;
				</button>
			{/each}
			<button type="button" class="btn btn-ghost btn-xs" onclick={() => setPeople([])}>
				{clear_selection()}
			</button>
		</div>
	{/if}
</section>

<details class="border-base-300 border-t pt-3">
	<summary class="cursor-pointer font-bold">
		{filtersLabel()}
		{#if activeFilters(filters) > 0}
			<span class="badge badge-primary badge-sm">{activeFilters(filters)}</span>
		{/if}
	</summary>
	<div class="flex flex-col gap-3 pt-2">
		<fieldset>
			<legend class="text-sm">{event_type()}</legend>
			{#each keys(EVENT_TYPES) as type (type)}
				<label class="flex min-h-9 cursor-pointer items-center gap-2">
					<input
						type="checkbox"
						class="checkbox checkbox-sm checkbox-primary"
						checked={filters.types.includes(type)}
						onchange={() => setFilters({ types: toggle(filters.types, type) })}
					/>
					<Icon path={EVENT_TYPES[type].icon} />
					{EVENT_TYPES[type].label()}
				</label>
			{/each}
		</fieldset>
		<fieldset>
			<legend class="text-sm">{importance()}</legend>
			{#each keys(IMPORTANCES) as level (level)}
				<label class="flex min-h-9 cursor-pointer items-center gap-2">
					<input
						type="checkbox"
						class="checkbox checkbox-sm checkbox-primary"
						checked={filters.importances.includes(level)}
						onchange={() => setFilters({ importances: toggle(filters.importances, level) })}
					/>
					<span class="flex w-5 justify-center">
						<span
							class="rounded-full bg-current"
							style:width="{IMPORTANCES[level].size}px"
							style:height="{IMPORTANCES[level].size}px"
						></span>
					</span>
					{IMPORTANCES[level].label()}
				</label>
			{/each}
		</fieldset>
		<PartialDateInput
			label={date_from()}
			value={filters.from}
			onChange={(from) => setFilters({ from })}
		/>
		<PartialDateInput label={date_to()} value={filters.to} onChange={(to) => setFilters({ to })} />
		{#if isReversed(filters.from, filters.to)}
			<p class="text-error text-sm" role="alert">{end_before_start()}</p>
		{/if}
		<label class="flex min-h-9 cursor-pointer items-center gap-2">
			<input
				type="checkbox"
				class="toggle toggle-sm toggle-primary"
				checked={filters.undated}
				onchange={() => setFilters({ undated: !filters.undated })}
			/>
			{include_undated()}
		</label>
		{#if activeFilters(filters) > 0}
			<button
				type="button"
				class="btn btn-sm self-start"
				onclick={() => setFilters(defaultFilters())}
			>
				{reset_filters()}
			</button>
		{/if}
	</div>
</details>

<section class="border-base-300 flex flex-col gap-2 border-t pt-3">
	<h4 class="font-bold">
		{events_on_map({ count: events.length })}
		{#if app.events.loading > 0}<span class="loading loading-spinner loading-xs"></span>{/if}
	</h4>
	{#if app.events.failure !== null}
		<p class="text-error text-sm" role="alert">{errorMessage(app.events.failure)}</p>
	{:else if selection.people.length === 0}
		<p class="text-sm opacity-70">{no_people_selected()}</p>
	{:else if events.length === 0 && app.events.loading === 0}
		<p class="text-sm opacity-70">{no_events_found()}</p>
	{/if}
	{#each events as event (event.id)}
		<EventSummary
			{event}
			note={hasPlace(event) ? undefined : no_location()}
			onclick={() => onOpen(event)}
		/>
	{/each}
</section>

<section class="border-base-300 flex flex-col gap-1 border-t pt-3 text-sm">
	<h4 class="font-bold">{legend()}</h4>
	{#if selection.people.length > 1}
		<span class="flex items-center gap-2">
			<span class="h-3 w-8 rounded-full" style:background-color={SHARED_COLOR}></span>
			{shared_event()}
		</span>
	{/if}
	{#each usedTransports as mode (mode)}
		{@const { color, width, dash, icon, label } = TRANSPORTS[mode]}
		<span class="flex items-center gap-2">
			<svg class="h-3 w-8" viewBox="0 0 32 12" aria-hidden="true">
				<line
					x1="0"
					x2="32"
					y1="6"
					y2="6"
					stroke={color}
					stroke-width={width}
					stroke-dasharray={dash?.map((part) => part * width).join(' ')}
				/>
			</svg>
			<Icon path={icon} class="h-4 w-4" />
			{label()}
		</span>
	{/each}
	<p class="pt-1 text-xs opacity-60">{map_privacy()}</p>
</section>
