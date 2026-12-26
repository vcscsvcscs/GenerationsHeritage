<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { getApp } from '$lib/app/state.svelte';
	import Dialog from '$lib/Dialog.svelte';
	import { formatPeriod } from '$lib/events/dates';
	import { eventTitle, participantName } from '$lib/events/model';
	import PartialDateInput from '$lib/events/PartialDateInput.svelte';
	import {
		cancel,
		date as dateLabel,
		health_age,
		health_age_invalid,
		health_audience,
		health_audience_later,
		health_audience_managers,
		health_audience_nobody,
		health_audience_unknown,
		health_cause_of_death,
		health_certainty,
		health_conflict,
		health_consent_accept,
		health_consent_title,
		health_date_future,
		health_edit_record,
		health_new_title,
		health_event,
		health_event_none,
		health_name_pending,
		health_note,
		health_visibility,
		keep_mine,
		load_theirs,
		me,
		save,
		unsaved_changes
	} from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import { errorMessage } from '$lib/recipe/errors';
	import {
		conflictOf,
		createRecord,
		getAudience,
		updateRecord,
		type Audience,
		type HealthRecord,
		type Visibility
	} from './api';
	import ConditionPicker from './ConditionPicker.svelte';
	import ConsentStep from './ConsentStep.svelte';
	import {
		CERTAINTIES,
		changesBetween,
		draftInput,
		isAge,
		isFuture,
		recordDraft,
		VISIBILITIES,
		type RecordDraft
	} from './model';

	let {
		record,
		personId,
		died = false,
		onSaved,
		onGone,
		onClose
	}: {
		/** The record to edit, or nothing to add one. */
		record?: HealthRecord;
		personId: number;
		died?: boolean;
		onSaved: (record: HealthRecord) => void;
		/** The record or the right to change it is not there anymore. */
		onGone: () => void;
		onClose: () => void;
	} = $props();

	const app = getApp();
	const own = personId === app.userId;

	let draft: RecordDraft = $state.raw(recordDraft(record));
	let version = record?.version ?? 0;
	/** Only what differs from this is sent. */
	let original = recordDraft(record);
	let conflict: HealthRecord | undefined = $state.raw();
	let audience: Audience | null | undefined = $state.raw();
	let saving = $state(false);
	/** Another name of the condition is typed but not added, which saving would lose. */
	let pendingName = $state(false);
	let error: string | null = $state(null);

	// Without the settings the server decides when saving.
	const consented = $derived(!app.health.known || app.health.consentAt !== undefined);
	const events = $derived(
		app.events
			.of(personId)
			.filter((event) =>
				event.participants.some((p) => p.person.id === personId && p.status === 'accepted')
			)
	);
	const problem = $derived(
		!isAge(draft.age) ? health_age_invalid() : isFuture(draft.date) ? health_date_future() : null
	);
	const seenBy = $derived(
		draft.visibility === 'private' ? [] : (audience?.[draft.visibility] ?? [])
	);

	const isDirty = () => pendingName || JSON.stringify(draft) !== JSON.stringify(original);
	const mayDiscard = () => !isDirty() || confirm(unsaved_changes());
	const change = (changes: Partial<RecordDraft>) => (draft = { ...draft, ...changes });

	function close() {
		if (!saving && mayDiscard()) onClose();
	}

	beforeNavigate(({ cancel, willUnload }) => {
		if (willUnload ? isDirty() : !mayDiscard()) cancel();
	});

	onMount(async () => {
		app.health.startAsking();
		void app.health.refresh();
		const result = await getAudience(personId);
		audience = result.ok ? result.data : null;
	});

	async function giveConsent() {
		saving = true;
		error = (await app.health.consent(true)) ? null : errorMessage(0);
		saving = false;
		await tick();
		document.querySelector<HTMLElement>('dialog[open] [data-first]')?.focus();
	}

	async function submit() {
		if (saving || problem || pendingName || !draft.term) return;
		const input = draftInput(draft);
		const changes = record ? changesBetween(draftInput(original), input) : {};
		if (record && Object.keys(changes).length === 0) return onClose();
		saving = true;
		error = null;
		const result = record
			? await updateRecord(record.id, version, changes)
			: await createRecord(personId, input);
		saving = false;

		if (result.ok) {
			onSaved(result.data);
			return onClose();
		}
		// The consent step takes the place of the form, which keeps what was entered.
		if (app.health.refused(result)) return;
		conflict = conflictOf(result);
		if (conflict) return;
		error = errorMessage(result.status);
		if (result.status === 403 || result.status === 404) onGone();
	}

	function loadTheirs() {
		if (!conflict) return;
		onSaved(conflict);
		version = conflict.version;
		original = recordDraft(conflict);
		draft = original;
		conflict = undefined;
	}

	function keepMine() {
		if (!conflict) return;
		version = conflict.version;
		conflict = undefined;
		void submit();
	}
</script>

<Dialog
	title={!consented ? health_consent_title() : record ? health_edit_record() : health_new_title()}
	onClose={close}
>
	{#if !consented}
		<ConsentStep />
		{#if error}
			<p class="text-error text-sm" role="alert">{error}</p>
		{/if}
	{:else}
		{#if conflict}
			<div class="alert alert-warning flex-col items-start" role="alert">
				<p>{health_conflict()}</p>
				<div class="flex flex-wrap gap-2">
					<button type="button" class="btn btn-sm" onclick={loadTheirs}>{load_theirs()}</button>
					<button type="button" class="btn btn-sm" onclick={keepMine}>{keep_mine()}</button>
				</div>
			</div>
		{/if}

		<!-- What is typed while saving would be lost. -->
		<div class="contents" inert={saving}>
			<ConditionPicker
				term={draft.term}
				onPick={(term) => change({ term })}
				onPending={(pending) => (pendingName = pending)}
			/>

			<div class="grid gap-3 sm:grid-cols-2">
				<label class="flex flex-col gap-1">
					<span class="text-sm">{health_age()}</span>
					<input
						type="text"
						inputmode="numeric"
						maxlength="3"
						class="input input-bordered w-full"
						aria-invalid={!isAge(draft.age)}
						value={draft.age}
						oninput={(e) => change({ age: e.currentTarget.value.trim() })}
					/>
				</label>
				<PartialDateInput
					label={dateLabel()}
					value={draft.date}
					onChange={(date) => change({ date })}
				/>
			</div>

			<fieldset>
				<legend class="mb-1 text-sm">{health_certainty()}</legend>
				<div class="flex flex-wrap gap-x-5 gap-y-2">
					{#each Object.entries(CERTAINTIES) as [value, label] (value)}
						<label class="flex min-h-8 items-center gap-2">
							<input
								type="radio"
								class="radio radio-sm"
								name="certainty"
								{value}
								checked={draft.certainty === value}
								onchange={() => change({ certainty: value as RecordDraft['certainty'] })}
							/>
							{label()}
						</label>
					{/each}
				</div>
			</fieldset>

			<!-- Nobody records what they died of themselves. -->
			{#if !own || died || draft.causeOfDeath}
				<label class="flex min-h-8 items-center gap-2">
					<input
						type="checkbox"
						class="checkbox checkbox-sm"
						checked={draft.causeOfDeath}
						onchange={(e) => change({ causeOfDeath: e.currentTarget.checked })}
					/>
					{health_cause_of_death()}
				</label>
			{/if}

			<label class="flex flex-col gap-1">
				<span class="text-sm">{health_note()}</span>
				<textarea
					class="textarea textarea-bordered w-full"
					rows="3"
					maxlength="2000"
					value={draft.note}
					oninput={(e) => change({ note: e.currentTarget.value })}
				></textarea>
			</label>

			{#if events.length > 0}
				<label class="flex flex-col gap-1">
					<span class="text-sm">{health_event()}</span>
					<select
						class="select select-bordered w-full"
						value={draft.eventId}
						onchange={(e) => change({ eventId: e.currentTarget.value })}
					>
						<option value="">{health_event_none()}</option>
						{#each events as event (event.id)}
							{@const period = formatPeriod(event, languageTag())}
							<option value={event.id}>
								{eventTitle(event)}{period ? ` (${period})` : ''}
							</option>
						{/each}
					</select>
				</label>
			{/if}

			<fieldset class="flex flex-col gap-2">
				<legend class="mb-1 font-semibold">{health_visibility()}</legend>
				{#each Object.entries(VISIBILITIES) as [value, option] (value)}
					<label class="flex items-start gap-3">
						<input
							type="radio"
							class="radio radio-sm mt-0.5"
							name="visibility"
							{value}
							checked={draft.visibility === value}
							onchange={() => change({ visibility: value as Visibility })}
						/>
						<span class="flex flex-col">
							<span>{option.label()}</span>
							<span class="text-sm opacity-70">{option.note(own)}</span>
						</span>
					</label>
				{/each}
				<div class="bg-base-200 rounded-box flex flex-col gap-1 p-3 text-sm" aria-live="polite">
					{#if draft.visibility !== 'private'}
						<p class="font-semibold">{health_audience()}</p>
						{#if audience === null}
							<p>{health_audience_unknown()}</p>
						{:else if audience === undefined}
							<span class="loading loading-spinner loading-xs"></span>
						{:else if seenBy.length === 0}
							<p>{health_audience_nobody()}</p>
						{:else}
							<ul class="flex flex-wrap gap-1">
								{#each seenBy as person (person.id)}
									<li class="badge badge-outline wrap-anywhere h-auto">
										{person.id === app.userId ? me() : participantName(person)}
									</li>
								{/each}
							</ul>
						{/if}
						<p class="opacity-70">{health_audience_later()}</p>
					{:else}
						<p>{VISIBILITIES.private.note(own)}</p>
					{/if}
					{#if !own}
						<p class="opacity-70">{health_audience_managers()}</p>
					{/if}
				</div>
			</fieldset>
		</div>
	{/if}

	{#snippet actions()}
		{#if consented && (error ?? problem)}
			<p class="text-error flex-1 self-center text-sm" role="alert">{error ?? problem}</p>
		{:else if consented && pendingName}
			<p class="flex-1 self-center text-sm" role="status">{health_name_pending()}</p>
		{/if}
		<button type="button" class="btn" onclick={close} disabled={saving}>{cancel()}</button>
		{#if consented}
			<button
				type="button"
				class="btn btn-primary"
				onclick={submit}
				disabled={saving ||
					problem !== null ||
					pendingName ||
					!draft.term ||
					conflict !== undefined}
			>
				{#if saving}<span class="loading loading-spinner loading-xs"></span>{/if}
				{save()}
			</button>
		{:else}
			<button
				type="button"
				class="btn btn-primary"
				onclick={giveConsent}
				disabled={saving || !app.health.accepted}
			>
				{health_consent_accept()}
			</button>
		{/if}
	{/snippet}
</Dialog>
