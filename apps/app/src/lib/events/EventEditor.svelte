<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { beforeNavigate } from '$app/navigation';
	import { mdiArrowDown, mdiArrowUp, mdiDelete, mdiImagePlus, mdiPlus } from '@mdi/js';
	import { getApp } from '$lib/app/state.svelte';
	import Dialog from '$lib/Dialog.svelte';
	import PersonPicker from '$lib/family/PersonPicker.svelte';
	import Icon from '$lib/Icon.svelte';
	import MediaGallery from '$lib/media/MediaGallery.svelte';
	import { MAX_UPLOAD_SIZE_LABEL } from '$lib/media/mediaLimits';
	import { createMediaSession } from '$lib/media/mediaSession';
	import { uploadMedia, type UploadFn } from '$lib/media/uploadMedia';
	import {
		add_life_event,
		add_stop,
		cancel,
		conflict_changed,
		conflict_changed_unknown,
		coordinates_invalid,
		edit_life_event,
		end_before_start,
		how_arrived,
		keep_mine,
		load_theirs,
		move_down,
		move_up,
		remove,
		save,
		save_and_add_media,
		stop_number,
		stop_photos_after_save,
		stops as stopsLabel,
		tag_warning,
		transport_unknown,
		travel_needs_stops,
		unsaved_changes,
		who_was_there
	} from '$lib/paraglide/messages';
	import { errorMessage } from '$lib/recipe/errors';
	import { conflictOf, createEvent, getEvent, updateEvent } from './api';
	import { isReversed } from './dates';
	import EventFields from './EventFields.svelte';
	import {
		EVENT_TYPES,
		TRANSPORTS,
		changesBetween,
		draftInput,
		eventDraft,
		keys,
		mediaUrls,
		mergeDraft,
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

	/** What is stored on the server, or nothing while a new event was not saved. */
	let stored: LifeEvent | undefined = $state.raw(event);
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

	/** Why it cannot be saved. */
	const problem = $derived.by(() => {
		const stops = draft.type === 'travel' ? draft.stops : [];
		if ([draft, ...stops].some((s) => isReversed(s.from, s.to))) return end_before_start();
		const places = draft.type === 'travel' ? stops.map((s) => s.key) : ['event'];
		return places.some((key) => invalidLocations.has(key)) ? coordinates_invalid() : null;
	});
	const locatedStops = $derived(draft.stops.filter((stop) => stop.location).length);

	const media = createMediaSession(() =>
		stored ? { type: 'life-event', id: stored.id } : undefined
	);
	let uploads = $state(0);
	const working = $derived(saving || uploads > 0);
	/** Whether the answer to a save was lost, so that it may have been stored anyway. */
	let unsure = false;

	const upload: UploadFn = async (file, onProgress, signal) => {
		uploads += 1;
		try {
			const url = await uploadMedia(
				{ type: 'life-event', id: stored!.id },
				file,
				undefined,
				onProgress,
				signal ? AbortSignal.any([signal, media.signal]) : media.signal
			);
			media.trackUpload(url);
			return url;
		} finally {
			uploads -= 1;
		}
	};

	/** Deletes uploads that were never saved, which nothing else would do. */
	onDestroy(async () => {
		if (unsure && stored) {
			const current = await getEvent(stored.id);
			if (!current.ok) return; // better an unused file than an event without its photo
			await media.commit(mediaUrls(current.data));
		}
		await media.dispose();
	});

	const mayDiscard = () => !isDirty() || confirm(unsaved_changes());

	function close() {
		if (!working && mayDiscard()) onClose();
	}

	beforeNavigate(({ cancel, willUnload }) => {
		if (willUnload ? isDirty() : !mayDiscard()) cancel();
	});

	// The dialog may be closed by leaving the page, which must not leave it open for the next one.
	onMount(() => () => (app.editing = undefined));

	const setValid = (key: string, isValid: boolean) =>
		isValid ? invalidLocations.delete(key) : invalidLocations.add(key);

	/** By key, as stops may have been moved or removed before a slow answer, like the position, arrives. */
	const setStop = (key: string, changes: Partial<StopDraft>) =>
		(draft = {
			...draft,
			stops: draft.stops.map((s) => (s.key === key ? { ...s, ...changes } : s))
		});

	const setStops = (stops: StopDraft[]) => (draft = { ...draft, stops });

	/** Continues with what is stored now. */
	function edit(current: LifeEvent) {
		stored = current;
		draft = eventDraft(current);
		version = current.version;
		original = draftInput(draft);
		tagged = [];
		saved = snapshot();
	}

	async function submit(stay = false) {
		if (working || problem) return;
		const input = draftInput(draft);
		const changes = changesBetween(original, input);
		if (stored && Object.keys(changes).length === 0) return onClose();
		// Files can also go with their stop. Those that are still used after saving are kept.
		mediaUrls(original).forEach(media.markRemoved);
		saving = true;
		error = null;
		const result = stored
			? await updateEvent(stored.id, version, changes)
			: await createEvent(personId, input, tagged);
		saving = false;

		if (result.ok) {
			app.events.set(result.data);
			unsure = false;
			void media.commit(mediaUrls(result.data));
			edit(result.data);
			if (!stay) onClose();
			return;
		}
		if (result.status === 0) unsure = true;
		conflict = conflictOf(result);
		if (!conflict) error = errorMessage(result.status);
	}

	function loadTheirs() {
		if (!conflict) return;
		app.events.set(conflict);
		void media.commit(mediaUrls(conflict));
		edit(conflict);
		invalidLocations.clear();
		conflict = undefined;
	}

	function keepMine() {
		if (!conflict) return;
		version = conflict.version;
		draft = mergeDraft(original, draft, conflict);
		conflict = undefined;
		void submit();
	}
</script>

<Dialog title={stored ? edit_life_event() : add_life_event()} onClose={close} wide>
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

	<!-- What is typed while saving would be lost. -->
	<div class="contents" inert={saving}>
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
				{#if !stored}
					<p class="text-sm opacity-70">{stop_photos_after_save()}</p>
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
										setStop(stop.key, {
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
							onChange={(changes) => setStop(stop.key, changes)}
							onValidLocation={(isValid) => setValid(stop.key, isValid)}
						/>
						{#if stored}
							<MediaGallery
								photos={stop.photos}
								photosOnly
								maxSizeLabel={MAX_UPLOAD_SIZE_LABEL}
								editorMode
								onChange={(_, photos) => setStop(stop.key, { photos })}
								{upload}
							/>
						{/if}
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

		{#if stored}
			<MediaGallery
				photos={draft.photos}
				videos={draft.videos}
				audios={draft.audios}
				editorMode
				onChange={(field, items) => (draft = { ...draft, [field]: items })}
				{upload}
			/>
		{:else}
			<section>
				<h4 class="font-semibold">{who_was_there()}</h4>
				<p class="mb-2 text-sm opacity-70">{tag_warning()}</p>
				<PersonPicker
					selected={tagged}
					exclude={[personId]}
					onChange={(selected) => (tagged = selected)}
				/>
			</section>
			<button
				type="button"
				class="btn btn-sm self-start"
				disabled={working || problem !== null}
				onclick={() => submit(true)}
			>
				<Icon path={mdiImagePlus} />
				{save_and_add_media()}
			</button>
		{/if}
	</div>

	{#snippet actions()}
		{#if error ?? problem}
			<p class="text-error flex-1 self-center text-sm" role="alert">{error ?? problem}</p>
		{/if}
		<button type="button" class="btn" onclick={close} disabled={working}>{cancel()}</button>
		<button
			type="button"
			class="btn btn-primary"
			onclick={() => submit()}
			disabled={working || problem !== null || conflict !== undefined}
		>
			{#if saving}<span class="loading loading-spinner loading-xs"></span>{/if}
			{save()}
		</button>
	{/snippet}
</Dialog>
