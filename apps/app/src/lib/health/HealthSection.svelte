<script lang="ts">
	import { onMount } from 'svelte';
	import { mdiPlus } from '@mdi/js';
	import { getApp } from '$lib/app/state.svelte';
	import { formatDate } from '$lib/events/dates';
	import { eventTitle } from '$lib/events/model';
	import Icon from '$lib/Icon.svelte';
	import {
		delete_action,
		edit,
		health,
		health_add_record,
		health_age_value,
		health_cause_of_death,
		health_changed,
		health_delete_confirm,
		health_make_private,
		health_none,
		health_visible_to
	} from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import { errorMessage } from '$lib/recipe/errors';
	import { deleteRecord, updateRecord, type HealthRecord } from './api';
	import { CATEGORIES, CERTAINTIES, groupByCategory, termName, VISIBILITIES } from './model';
	import RecordEditor from './RecordEditor.svelte';
	import { RecordList } from './records.svelte';

	let { personId, died = false }: { personId: number; died?: boolean } = $props();

	const app = getApp();
	const list = new RecordList(personId);
	let busy = $state(false);
	let error: string | null = $state(null);
	let editing: { record?: HealthRecord } | undefined = $state.raw();

	const groups = $derived(groupByCategory(list.records, languageTag()));
	const events = $derived(app.events.of(personId));
	/** Nothing tells those who cannot add records that there might be hidden ones. */
	const shown = $derived(
		list.failure !== null
			? app.family.manages(personId)
			: !list.loading && (list.canEdit || list.records.length > 0)
	);

	onMount(() => void list.load());

	async function change(record: HealthRecord, remove: boolean) {
		if (busy) return;
		busy = true;
		error = null;
		const result = remove
			? await deleteRecord(record.id, record.version)
			: await updateRecord(record.id, record.version, { visibility: 'private' });
		if (result.ok && remove) {
			list.removed(record.id);
			app.highlight.clear();
		} else if (result.ok) list.saved(result.data as HealthRecord);
		else {
			// Someone changed it: show what is there now before trying again.
			if ([403, 404, 409].includes(result.status)) await list.load();
			error = result.status === 409 ? health_changed() : errorMessage(result.status);
		}
		busy = false;
	}

	function remove(record: HealthRecord) {
		const name = termName(record.term, languageTag());
		if (confirm(health_delete_confirm({ name }))) void change(record, true);
	}
</script>

{#if shown}
	<section class="flex flex-col gap-2" data-testid="health">
		<div class="divider">{health()}</div>
		{#if list.failure !== null}
			<div class="alert alert-error alert-soft py-2 text-sm" role="alert">
				{errorMessage(list.failure)}
			</div>
		{:else if list.records.length === 0}
			<p class="text-center text-sm opacity-70">{health_none()}</p>
		{/if}
		{#if error}
			<div class="alert alert-error alert-soft py-2 text-sm" role="alert">{error}</div>
		{/if}
		{#each groups as group (group.category)}
			<h4 class="text-sm font-semibold opacity-70">{CATEGORIES[group.category]()}</h4>
			<ul class="flex flex-col gap-2">
				{#each group.records as record (record.id)}
					{@const name = termName(record.term, languageTag())}
					{@const event = events.find((e) => e.id === record.event_id)}
					<li class="border-base-300 rounded-box flex flex-col gap-1 border p-3">
						<h5 class="wrap-anywhere font-semibold">{name}</h5>
						<p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
							{#if record.onset_age !== undefined && record.onset_age !== null}
								<span>{health_age_value({ age: record.onset_age })}</span>
							{/if}
							{#if record.date}
								<span>{formatDate(record.date, languageTag())}</span>
							{/if}
							<span>{CERTAINTIES[record.certainty]()}</span>
							{#if record.cause_of_death}
								<span class="badge badge-neutral badge-sm h-auto">{health_cause_of_death()}</span>
							{/if}
						</p>
						{#if record.note}
							<p class="wrap-anywhere text-sm whitespace-pre-line">{record.note}</p>
						{/if}
						{#if event}
							<button
								type="button"
								class="link wrap-anywhere self-start text-left text-sm"
								onclick={() => app.openEvent(event)}
							>
								{eventTitle(event)}
							</button>
						{/if}
						{#if list.canEdit}
							<p class="text-sm opacity-70">
								{health_visible_to({ who: VISIBILITIES[record.visibility].label() })}
							</p>
							<div class="flex flex-wrap items-center justify-end gap-1">
								<!-- Editing needs consent, hiding does not. -->
								{#if app.health.known && app.health.consentAt === undefined && record.visibility !== 'private'}
									<button
										type="button"
										class="btn btn-sm"
										disabled={busy}
										onclick={() => change(record, false)}
									>
										{health_make_private()}
									</button>
								{/if}
								<button
									type="button"
									class="btn btn-ghost btn-sm"
									aria-label="{edit()}: {name}"
									disabled={busy}
									onclick={() => (editing = { record })}
								>
									{edit()}
								</button>
								<button
									type="button"
									class="btn btn-ghost btn-sm text-error"
									aria-label="{delete_action()}: {name}"
									disabled={busy}
									onclick={() => remove(record)}
								>
									{delete_action()}
								</button>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/each}
		{#if list.canEdit}
			<button
				type="button"
				class="btn btn-primary btn-sm self-center"
				onclick={() => (editing = {})}
			>
				<Icon path={mdiPlus} />
				{health_add_record()}
			</button>
		{/if}
	</section>
{/if}

{#if editing}
	<RecordEditor
		{...editing}
		{personId}
		{died}
		onSaved={(record) => list.saved(record)}
		onGone={() => void list.load()}
		onClose={() => (editing = undefined)}
	/>
{/if}
