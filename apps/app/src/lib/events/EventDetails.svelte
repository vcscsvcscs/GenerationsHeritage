<script lang="ts">
	import { mdiAccountPlus, mdiMapMarker } from '@mdi/js';
	import type { ApiResult } from '$lib/api/call';
	import { getApp } from '$lib/app/state.svelte';
	import { eventComments } from '$lib/comments/api';
	import Comments from '$lib/comments/Comments.svelte';
	import Dialog from '$lib/Dialog.svelte';
	import PersonPicker from '$lib/family/PersonPicker.svelte';
	import Icon from '$lib/Icon.svelte';
	import MediaGallery from '$lib/media/MediaGallery.svelte';
	import {
		accept,
		decline,
		delete_event,
		delete_event_confirm,
		edit,
		last_edited_by,
		leave_event,
		leave_event_confirm,
		leave_event_for,
		me,
		perspectives,
		status_declined,
		status_pending,
		tag_people,
		tag_warning,
		who_was_there,
		withdraw_invite,
		your_perspective
	} from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import { errorMessage } from '$lib/recipe/errors';
	import PersonAvatar from '$lib/recipe/PersonAvatar.svelte';
	import {
		answerInvite,
		conflictOf,
		deleteEvent,
		getEvent,
		removeParticipant,
		tagPeople
	} from './api';
	import { formatPeriod } from './dates';
	import {
		EVENT_TYPES,
		IMPORTANCES,
		TRANSPORTS,
		eventTitle,
		participantName,
		type EventParticipant,
		type EventStop,
		type LifeEvent
	} from './model';

	let { event, onClose }: { event: LifeEvent; onClose: () => void } = $props();

	const app = getApp();
	let busy = $state(false);
	let error: string | null = $state(null);
	let tagging = $state(false);
	let tagged: number[] = $state.raw([]);

	const participantIds = $derived(
		event.participants.flatMap(({ person }) => (person.id === undefined ? [] : [person.id]))
	);

	async function run<T>(request: () => Promise<ApiResult<T>>): Promise<T | undefined> {
		if (busy) return;
		busy = true;
		error = null;
		const result = await request();
		busy = false;
		if (result.ok) return result.data;

		const current = conflictOf(result);
		if (current) app.events.set(current);
		error = errorMessage(result.status);
	}

	async function answer(participant: EventParticipant, accepting: boolean) {
		const changed = await run(() => answerInvite(event.id, participant.person.id!, accepting));
		if (!changed) return;
		app.events.set(changed);
		void app.events.loadInvites();
	}

	async function takeOut(participant: EventParticipant) {
		const leaving = participant.status === 'accepted';
		if (leaving && !confirm(leave_event_confirm())) return;
		const done = await run(() => removeParticipant(event.id, participant.person.id!));
		if (done === undefined) return;

		// Whoever left may not be able to see it any more.
		const current = await getEvent(event.id);
		if (current.ok) app.events.set(current.data);
		else {
			app.events.remove(event.id);
			onClose();
		}
	}

	async function tag() {
		const changed = await run(() => tagPeople(event.id, tagged));
		if (!changed) return;
		app.events.set(changed);
		tagging = false;
		tagged = [];
	}

	async function destroy() {
		if (!confirm(delete_event_confirm({ count: event.comment_count }))) return;
		const done = await run(() => deleteEvent(event.id, event.version));
		if (done === undefined) return;
		app.events.remove(event.id);
		onClose();
	}
</script>

{#snippet facts(content: LifeEvent | EventStop)}
	<div class="flex flex-wrap items-center gap-2 text-sm">
		{#if content.type}
			<span class="badge badge-soft gap-1">
				<Icon path={EVENT_TYPES[content.type].icon} class="h-4 w-4" />
				{EVENT_TYPES[content.type].label()}
			</span>
		{/if}
		{#if content.importance}
			<span class="badge badge-outline">{IMPORTANCES[content.importance].label()}</span>
		{/if}
		{#if formatPeriod(content, languageTag())}
			<span>{formatPeriod(content, languageTag())}</span>
		{/if}
	</div>
	{#if content.location}
		<p class="flex items-center gap-1 text-sm">
			<Icon path={mdiMapMarker} class="h-4 w-4" />
			{content.location.description ||
				`${content.location.lat.toFixed(4)}, ${content.location.lng.toFixed(4)}`}
		</p>
	{/if}
{/snippet}

<Dialog title={eventTitle(event)} {onClose}>
	{#if error}
		<div class="alert alert-error alert-soft py-2 text-sm" role="alert">{error}</div>
	{/if}

	{@render facts(event)}
	{#if event.description && event.description !== eventTitle(event)}
		<p class="break-words whitespace-pre-wrap">{event.description}</p>
	{/if}

	{#if event.stops?.length}
		<ol class="flex flex-col">
			{#each event.stops as stop, index (index)}
				{#if index > 0}
					{@const mode = stop.transport && TRANSPORTS[stop.transport]}
					<li
						class="ml-3 flex min-h-8 items-center gap-2 border-l-4 pl-3 text-sm"
						style:border-color={mode?.color ?? '#868e96'}
						style:border-left-style={mode?.dash ? 'dashed' : 'solid'}
					>
						{#if mode}
							<Icon path={mode.icon} />
							{mode.label()}
						{/if}
					</li>
				{/if}
				<li class="bg-base-200 rounded-box flex flex-col gap-1 p-3">
					{#if stop.description}
						<p class="break-words whitespace-pre-wrap">{stop.description}</p>
					{/if}
					{@render facts(stop)}
					<MediaGallery photos={stop.photos} photosOnly />
				</li>
			{/each}
		</ol>
	{/if}

	<MediaGallery photos={event.photos} videos={event.videos} audios={event.audios} />

	<section class="flex flex-col gap-2">
		<h4 class="font-bold">{who_was_there()}</h4>
		<ul class="flex flex-col gap-1">
			{#each event.participants as participant (participant.key)}
				<li class="flex min-h-9 flex-wrap items-center gap-2">
					<PersonAvatar
						person={participant.person.hidden ? null : participant.person}
						size="h-7 w-7 text-xs"
					/>
					<span class="min-w-0 flex-1 truncate">
						{participantName(participant.person)}
						{#if participant.is_me}<span class="opacity-60">({me()})</span>{/if}
					</span>
					{#if participant.status !== 'accepted'}
						<span class="badge badge-ghost badge-sm">
							{participant.status === 'pending' ? status_pending() : status_declined()}
						</span>
					{/if}
					{#if participant.can_respond}
						<button
							type="button"
							class="btn btn-primary btn-sm"
							disabled={busy}
							onclick={() => answer(participant, true)}>{accept()}</button
						>
						{#if participant.status === 'pending'}
							<button
								type="button"
								class="btn btn-sm"
								disabled={busy}
								onclick={() => answer(participant, false)}>{decline()}</button
							>
						{/if}
					{/if}
					{#if participant.can_remove}
						<button
							type="button"
							class="btn btn-ghost btn-sm"
							disabled={busy}
							onclick={() => takeOut(participant)}
						>
							{#if participant.status === 'pending'}
								{withdraw_invite()}
							{:else if participant.is_me}
								{leave_event()}
							{:else}
								{leave_event_for({ name: participantName(participant.person) })}
							{/if}
						</button>
					{/if}
				</li>
			{/each}
		</ul>
		{#if event.can_edit}
			{#if tagging}
				<p class="text-sm opacity-70">{tag_warning()}</p>
				<PersonPicker
					selected={tagged}
					exclude={participantIds}
					onChange={(selected) => (tagged = selected)}
				/>
			{/if}
			<button
				type="button"
				class="btn btn-sm self-start {tagging ? 'btn-primary' : ''}"
				disabled={busy || (tagging && tagged.length === 0)}
				onclick={() => (tagging ? tag() : (tagging = true))}
			>
				<Icon path={mdiAccountPlus} />
				{tag_people()}
			</button>
		{/if}
	</section>

	{#key event.id}
		<Comments
			source={eventComments(event.id)}
			title={perspectives()}
			placeholder={your_perspective()}
			onCount={(comment_count) => app.events.set({ ...event, comment_count })}
		/>
	{/key}

	{#if event.updated_by && event.version > 1}
		<p class="text-xs opacity-60">
			{last_edited_by({ name: participantName(event.updated_by) })}
		</p>
	{/if}

	{#snippet actions()}
		{#if event.can_delete}
			<button type="button" class="btn btn-ghost text-error" disabled={busy} onclick={destroy}>
				{delete_event()}
			</button>
		{/if}
		{#if event.can_edit}
			<button
				type="button"
				class="btn btn-primary"
				disabled={busy}
				onclick={() => (app.editing = { event, personId: app.userId })}
			>
				{edit()}
			</button>
		{/if}
	{/snippet}
</Dialog>
