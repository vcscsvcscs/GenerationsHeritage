<script lang="ts">
	import {
		date_from,
		date_to,
		description,
		end_before_start,
		event_type,
		importance
	} from '$lib/paraglide/messages';
	import { isReversed } from './dates';
	import LocationInput from './LocationInput.svelte';
	import { EVENT_TYPES, IMPORTANCES, keys, type EventDraft, type EventType } from './model';
	import PartialDateInput from './PartialDateInput.svelte';

	type Fields = Omit<EventDraft, 'stops'>;

	let {
		draft,
		types = keys(EVENT_TYPES),
		showLocation = true,
		onChange,
		onType = (type) => onChange({ type }),
		onValidLocation = () => {}
	}: {
		draft: Fields;
		types?: EventType[];
		showLocation?: boolean;
		/** Called with only what changed. */
		onChange: (changes: Partial<Fields>) => void;
		onType?: (type: EventType) => void;
		onValidLocation?: (valid: boolean) => void;
	} = $props();
</script>

<label class="flex flex-col gap-1">
	<span class="text-sm">{description()}</span>
	<textarea
		class="textarea textarea-bordered w-full"
		rows="2"
		maxlength="5000"
		value={draft.description}
		oninput={(e) => onChange({ description: e.currentTarget.value })}
	></textarea>
</label>

<div class="grid gap-3 sm:grid-cols-2">
	<label class="flex flex-col gap-1">
		<span class="text-sm">{event_type()}</span>
		<select
			class="select select-bordered w-full"
			value={draft.type}
			onchange={(e) => onType(e.currentTarget.value as EventType)}
		>
			{#each types as type (type)}
				<option value={type}>{EVENT_TYPES[type].label()}</option>
			{/each}
		</select>
	</label>
	<label class="flex flex-col gap-1">
		<span class="text-sm">{importance()}</span>
		<select
			class="select select-bordered w-full"
			value={draft.importance}
			onchange={(e) => onChange({ importance: e.currentTarget.value as Fields['importance'] })}
		>
			{#each keys(IMPORTANCES) as level (level)}
				<option value={level}>{IMPORTANCES[level].label()}</option>
			{/each}
		</select>
	</label>
	<PartialDateInput
		label={date_from()}
		value={draft.from}
		onChange={(from) => onChange({ from })}
	/>
	<PartialDateInput label={date_to()} value={draft.to} onChange={(to) => onChange({ to })} />
</div>
{#if isReversed(draft.from, draft.to)}
	<p class="text-error text-sm" role="alert">{end_before_start()}</p>
{/if}

{#if showLocation}
	<LocationInput
		value={draft.location}
		onChange={(location) => onChange({ location })}
		onValid={onValidLocation}
	/>
{/if}
