<script lang="ts">
	import { mdiCheckCircle } from '@mdi/js';
	import { getApp } from '$lib/app/state.svelte';
	import Icon from '$lib/Icon.svelte';
	import {
		family_health_clear,
		family_health_highlighted,
		family_health_none_in_tree,
		family_health_not_in_tree
	} from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import { termName } from './model';

	let { onClear }: { onClear: () => void } = $props();

	const { highlight, family } = getApp();

	/** Some relatives are further away than the tree reaches. */
	const missing = $derived.by(() => {
		if (!highlight.current) return 0;
		const shown = new Set(family.people.map((person) => person.id));
		return [...highlight.current.people].filter((id) => !shown.has(id)).length;
	});
</script>

<!-- Always there, so that a screen reader announces what appears in it. -->
<div role="status" class="max-w-full">
	{#if highlight.current}
		<div
			class="bg-base-100 border-base-content rounded-box pointer-events-auto flex items-center gap-2 border py-1 pr-1 pl-3 shadow"
		>
			<Icon path={mdiCheckCircle} />
			<div class="min-w-0 py-1 text-sm">
				<p class="wrap-anywhere font-semibold">
					{family_health_highlighted({ name: termName(highlight.current.term, languageTag()) })}
				</p>
				{#if missing === highlight.current.people.size}
					<p class="text-xs">{family_health_none_in_tree()}</p>
				{:else if missing > 0}
					<p class="text-xs">{family_health_not_in_tree({ count: missing })}</p>
				{/if}
			</div>
			<button
				type="button"
				class="btn btn-sm shrink-0"
				onclick={() => {
					highlight.clear();
					onClear();
				}}
			>
				{family_health_clear()}
			</button>
		</div>
	{/if}
</div>
