<script lang="ts">
	import { onMount } from 'svelte';
	import { mdiFamilyTree } from '@mdi/js';
	import { getApp } from '$lib/app/state.svelte';
	import Dialog from '$lib/Dialog.svelte';
	import Icon from '$lib/Icon.svelte';
	import {
		family_health_all,
		family_health_empty,
		family_health_empty_how,
		family_health_filter,
		family_health_note,
		family_health_retry,
		family_health_show,
		family_health_title,
		health_age_value,
		health_cause_of_death,
		loading
	} from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import { errorMessage } from '$lib/recipe/errors';
	import { personName } from '$lib/recipe/model';
	import PersonAvatar from '$lib/recipe/PersonAvatar.svelte';
	import { getFamilyHealth, type ConditionCategory } from './api';
	import { byPerson, groupSummary, relationName, SIDES, type FamilyGroup } from './family';
	import { CATEGORIES, CERTAINTIES, termName } from './model';

	let { onClose }: { onClose: () => void } = $props();

	const app = getApp();
	let groups: FamilyGroup[] | undefined = $state.raw();
	/** Http status of the load if it failed. */
	let failure: number | null = $state(null);
	let filter: ConditionCategory | undefined = $state();

	const categories = $derived(
		(Object.keys(CATEGORIES) as ConditionCategory[]).filter((category) =>
			groups?.some((group) => group.term.category === category)
		)
	);
	const shown = $derived(groups?.filter((group) => !filter || group.term.category === filter));

	async function load() {
		failure = null;
		const result = await getFamilyHealth();
		if (result.ok) groups = result.data.groups;
		else failure = result.status;
	}

	function show(group: FamilyGroup) {
		app.highlight.show(group);
		onClose();
	}

	onMount(() => void load());
</script>

<Dialog title={family_health_title()} {onClose}>
	{#if failure !== null}
		<div class="border-base-content rounded-box flex flex-col items-start gap-2 border p-3">
			<p role="alert">{errorMessage(failure)}</p>
			<button type="button" class="btn btn-sm" onclick={load}>{family_health_retry()}</button>
		</div>
	{:else if !shown}
		<div class="flex justify-center p-8" role="status">
			<span class="loading loading-spinner loading-lg" aria-hidden="true"></span>
			<span class="sr-only">{loading()}</span>
		</div>
	{:else if groups?.length === 0}
		<div class="flex flex-col gap-2 py-4 text-center">
			<p class="font-semibold">{family_health_empty()}</p>
			<p class="text-sm">{family_health_empty_how()}</p>
		</div>
	{:else}
		{#if categories.length > 1}
			<div class="flex flex-wrap gap-2" role="group" aria-label={family_health_filter()}>
				{#each [undefined, ...categories] as category (category)}
					<button
						type="button"
						class="btn btn-sm {filter === category ? 'btn-primary' : ''}"
						aria-pressed={filter === category}
						onclick={() => (filter = category)}
					>
						{category ? CATEGORIES[category]() : family_health_all()}
					</button>
				{/each}
			</div>
		{/if}
		{#each shown as group (group.term.id)}
			{@const name = termName(group.term, languageTag())}
			<article class="border-base-300 rounded-box flex shrink-0 flex-col gap-2 border p-3">
				<header>
					<h4 class="wrap-anywhere font-semibold">{name}</h4>
					<p class="text-xs opacity-70">{CATEGORIES[group.term.category]()}</p>
					<p class="text-sm">{groupSummary(group.entries, app.userId)}</p>
				</header>
				<ul class="divide-base-300 border-base-300 flex flex-col divide-y border-y">
					{#each byPerson(group.entries) as records (records[0].person.id)}
						{@const { person, up, down, side } = records[0]}
						<li class="flex gap-2 py-2">
							<PersonAvatar {person} size="h-8 w-8 text-xs" />
							<div class="min-w-0 flex-1 text-sm">
								<p class="wrap-anywhere font-medium">{personName(person)}</p>
								<p class="text-xs opacity-70">
									{relationName(up, down)}{person.id === app.userId
										? ''
										: ` · ${SIDES[side].label()}`}
								</p>
								<ul>
									{#each records as record, index (index)}
										<li class="flex flex-wrap items-center gap-x-2">
											{#if record.onset_age !== undefined}
												<span>{health_age_value({ age: record.onset_age })}</span>
											{/if}
											<span>{CERTAINTIES[record.certainty]()}</span>
											{#if record.cause_of_death}
												<span class="badge badge-neutral badge-sm h-auto"
													>{health_cause_of_death()}</span
												>
											{/if}
										</li>
									{/each}
								</ul>
							</div>
						</li>
					{/each}
				</ul>
				<button
					type="button"
					class="btn btn-sm self-end"
					aria-label="{family_health_show()}: {name}"
					onclick={() => show(group)}
				>
					<Icon path={mdiFamilyTree} />
					{family_health_show()}
				</button>
			</article>
		{/each}
	{/if}

	{#snippet actions()}
		<p class="w-full text-xs">{family_health_note()}</p>
	{/snippet}
</Dialog>
