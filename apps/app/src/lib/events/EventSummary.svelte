<script lang="ts">
	import { mdiCommentTextOutline, mdiMapMarker } from '@mdi/js';
	import Icon from '$lib/Icon.svelte';
	import { comments, undated } from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import PersonAvatar from '$lib/recipe/PersonAvatar.svelte';
	import { formatPeriod } from './dates';
	import { EVENT_TYPES, accepted, eventTitle, participantName, type LifeEvent } from './model';

	let {
		event,
		note,
		onclick
	}: {
		event: LifeEvent;
		/** Extra text, for example that it is not on the map. */
		note?: string;
		onclick: () => void;
	} = $props();

	const people = $derived(accepted(event));
	const place = $derived(
		event.location?.description ??
			(event.stops ?? [])
				.map((stop) => stop.location?.description)
				.filter(Boolean)
				.join(' → ')
	);
</script>

<button
	type="button"
	class="bg-base-200 hover:bg-base-300 rounded-box flex w-full cursor-pointer items-start gap-3 p-3 text-left"
	{onclick}
>
	<Icon
		path={EVENT_TYPES[event.type].icon}
		label={EVENT_TYPES[event.type].label()}
		class="mt-0.5 h-6 w-6"
	/>
	<span class="flex min-w-0 flex-1 flex-col gap-0.5">
		<span class="line-clamp-2 font-semibold break-words">{eventTitle(event)}</span>
		<span class="text-sm opacity-70">
			{formatPeriod(event, languageTag()) ?? undated()}{note ? ` · ${note}` : ''}
		</span>
		{#if place}
			<span class="flex items-center gap-1 text-sm opacity-70">
				<Icon path={mdiMapMarker} class="h-4 w-4" />
				<span class="truncate">{place}</span>
			</span>
		{/if}
	</span>
	<span class="flex shrink-0 flex-col items-end gap-1">
		{#if people.length > 1}
			<span class="flex -space-x-2" title={people.map((p) => participantName(p.person)).join(', ')}>
				{#each people.slice(0, 4) as { key, person } (key)}
					<PersonAvatar {person} size="h-6 w-6 text-[10px] ring-2 ring-base-200" />
				{/each}
			</span>
		{/if}
		{#if event.comment_count > 0}
			<span class="flex items-center gap-1 text-xs opacity-70">
				<Icon path={mdiCommentTextOutline} class="h-4 w-4" label={comments()} />
				{event.comment_count}
			</span>
		{/if}
	</span>
</button>
