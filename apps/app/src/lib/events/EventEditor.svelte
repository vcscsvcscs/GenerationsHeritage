<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { beforeNavigate } from '$app/navigation';
	import { mdiArrowDown, mdiArrowUp, mdiDelete, mdiPlus } from '@mdi/js';
	import { getApp } from '$lib/app/state.svelte';
	import Dialog from '$lib/Dialog.svelte';
	import PersonPicker from '$lib/family/PersonPicker.svelte';
	import Icon from '$lib/Icon.svelte';
	import {
		add_life_event,
		add_stop,
		cancel,
		conflict_changed,
		conflict_changed_unknown,
		edit_life_event,
		how_arrived,
		keep_mine,
		load_theirs,
		move_down,
		move_up,
		remove,
		save,
		stop_number,
		stops as stopsLabel,
		tag_warning,
		transport_unknown,
		travel_needs_stops,
		unsaved_changes,
		who_was_there
	} from '$lib/paraglide/messages';
	import { errorMessage } from '$lib/recipe/errors';
	import { conflictOf, createEvent, updateEvent } from './api';
	import { isReversed } from './dates';
	import EventFields from './EventFields.svelte';
	import {
		EVENT_TYPES,
		TRANSPORTS,
		changesBetween,
		draftInput,
		eventDraft,
		keys,
		move,
		participantName,
		stopDraft,
		withType,
		type EventDraft,
		type LifeEvent,
		type StopDraft,
		type Transport
	} from './model';

	let {
		event,
		personId,
		onClose
	}: {
		/** The event to edit, or nothing to create one. */
		event?: LifeEvent;
		/** The profile a new event is added to. */
		personId: number;
		onClose: () => void;
	} = $props();

	const app = getApp();
	const MAX_STOPS = 50;

	let draft: EventDraft = $state.raw(eventDraft(event));
	let version = event?.version ?? 0;
	/** The contents that were loaded. Only what differs from them is sent. */
	let original = draftInput(eventDraft(event));
	let tagged: number[] = $state.raw([]);
	let conflict: LifeEvent | undefined = $state.raw();
	let saving = $state(false);
	let error: string | null = $state(null);
	/** Places where the typed coordinates cannot be used. */
	const invalidLocations = new SvelteSet<string>();

	const snapshot = () => JSON.stringify([draftInput(draft), tagged]);
	let saved = snapshot();
	const isDirty = () => snapshot() !== saved;

	const valid = $derived(
		!isReversed(draft.from, draft.to) &&
			(draft.type === 'travel'
				? draft.stops.every((s) => !isReversed(s.from, s.to) && !invalidLocations.has(s.key))
				: !invalidLocations.has('event'))
	);
	const locatedStops = $derived(draft.stops.filter((stop) => stop.location).length);

	const mayDiscard = () => !isDirty() || confirm(unsaved_changes());

	function close() {
		if (!saving && mayDiscard()) onClose();
	}

	beforeNavigate(({ cancel, willUnload }) => {
		if (willUnload ? isDirty() : !mayDiscard()) cancel();
	});

	// The dialog may be closed by leaving the page, which must not leave it open for the next one.
	onMount(() => () => (app.editing = undefined));

	const setValid = (key: string, isValid: boolean) =>
		isValid ? invalidLocations.delete(key) : invalidLocations.add(key);

	const setStop = (index: number, stop: StopDraft) =>
		(draft = { ...draft, stops: draft.stops.map((s, i) => (i === index ? stop : s)) });

	const setStops = (stops: StopDraft[]) => (draft = { ...draft, stops });

	async function submit() {
		if (saving || !valid) return;
		const input = draftInput(draft);
		const changes = changesBetween(original, input);
		if (event && Object.keys(changes).length === 0) return onClose();
		saving = true;
		error = null;
		const result = event
			? await updateEvent(event.id, version, changes)
			: await createEvent(personId, input, tagged);
		saving = false;

		if (result.ok) {
			app.events.set(result.data);
			saved = snapshot();
			onClose();
			return;
		}
		conflict = conflictOf(result);
		if (!conflict) error = errorMessage(result.status);
	}

	function loadTheirs() {
		if (!conflict) return;
		app.events.set(conflict);
		draft = eventDraft(conflict);
		version = conflict.version;
		original = draftInput(draft);
		saved = snapshot();
		invalidLocations.clear();
		conflict = undefined;
	}

	function keepMine() {
		if (!conflict) return;
		version = conflict.version;
		conflict = undefined;
		void submit();
	}
</script>

<Dialog title={event ? edit_life_event() : add_life_event()} onClose={close} wide>
	{#if conflict}
		<div class="alert alert-warning flex-col items-start" role="alert">
			<p>
				{conflict.updated_by
					? conflict_changed({ name: participantName(conflict.updated_by) })
					: conflict_changed_unknown()}
			</p>
			<div class="flex flex-wrap gap-2">
				<button type="button" class="btn btn-sm" onclick={loadTheirs}>{load_theirs()}</button>
				<button type="button" class="btn btn-sm" onclick={keepMine}>{keep_mine()}</button>
			</div>
		</div>
	{/if}

	<EventFields
		{draft}
		showLocation={draft.type !== 'travel'}
		onChange={(changes) => (draft = { ...draft, ...changes })}
		onType={(type) => (draft = withType(draft, type))}
		onValidLocation={(isValid) => setValid('event', isValid)}
	/>

	{#if draft.type === 'travel'}
		<section class="flex flex-col gap-3">
			<h4 class="font-semibold">{stopsLabel()}</h4>
			{#if locatedStops < 2}
				<p class="text-sm opacity-70">{travel_needs_stops()}</p>
			{/if}
			{#each draft.stops as stop, index (stop.key)}
				<fieldset class="border-base-300 rounded-box flex min-w-0 flex-col gap-3 border p-3">
					<legend class="sr-only">{stop_number({ number: index + 1 })}</legend>
					<div class="flex items-center">
						<span class="flex-1 font-semibold">{stop_number({ number: index + 1 })}</span>
						<button
							type="button"
							class="btn btn-ghost btn-sm btn-square"
							aria-label={move_up()}
							disabled={index === 0}
							onclick={() => setStops(move(draft.stops, index, -1))}
						>
							<Icon path={mdiArrowUp} />
						</button>
						<button
							type="button"
							class="btn btn-ghost btn-sm btn-square"
							aria-label={move_down()}
							disabled={index === draft.stops.length - 1}
							onclick={() => setStops(move(draft.stops, index, 1))}
						>
							<Icon path={mdiArrowDown} />
						</button>
						<button
							type="button"
							class="btn btn-ghost btn-sm btn-square text-error"
							aria-label={remove()}
							onclick={() => setStops(draft.stops.filter((s) => s.key !== stop.key))}
						>
							<Icon path={mdiDelete} />
						</button>
					</div>
					{#if index > 0}
						<label class="flex flex-col gap-1">
							<span class="text-sm">{how_arrived()}</span>
							<select
								class="select select-bordered w-full"
								value={stop.transport ?? ''}
								onchange={(e) =>
									setStop(index, {
										...stop,
										transport: (e.currentTarget.value || null) as Transport | null
									})}
							>
								<option value="">{transport_unknown()}</option>
								{#each keys(TRANSPORTS) as mode (mode)}
									<option value={mode}>{TRANSPORTS[mode].label()}</option>
								{/each}
							</select>
						</label>
					{/if}
					<EventFields
						draft={stop}
						types={keys(EVENT_TYPES).filter((type) => type !== 'travel')}
						onChange={(changes) => setStop(index, { ...stop, ...changes })}
						onValidLocation={(isValid) => setValid(stop.key, isValid)}
					/>
				</fieldset>
			{/each}
			<button
				type="button"
				class="btn btn-outline btn-sm self-start"
				disabled={draft.stops.length >= MAX_STOPS}
				onclick={() => setStops([...draft.stops, stopDraft()])}
			>
				<Icon path={mdiPlus} />
				{add_stop()}
			</button>
		</section>
	{/if}

	{#if !event}
		<section>
			<h4 class="font-semibold">{who_was_there()}</h4>
			<p class="mb-2 text-sm opacity-70">{tag_warning()}</p>
			<PersonPicker
				selected={tagged}
				exclude={[personId]}
				onChange={(selected) => (tagged = selected)}
			/>
		</section>
	{/if}

	{#snippet actions()}
		{#if error}
			<p class="text-error flex-1 self-center text-sm" role="alert">{error}</p>
		{/if}
		<button type="button" class="btn" onclick={close} disabled={saving}>{cancel()}</button>
		<button
			type="button"
			class="btn btn-primary"
			onclick={submit}
			disabled={saving || !valid || conflict !== undefined}
		>
			{#if saving}<span class="loading loading-spinner loading-xs"></span>{/if}
			{save()}
		</button>
	{/snippet}
</Dialog>
