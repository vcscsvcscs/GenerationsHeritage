<script lang="ts">
	import { me, search_people } from '$lib/paraglide/messages';
	import PersonAvatar from '$lib/recipe/PersonAvatar.svelte';
	import { personName } from '$lib/name';
	import { getApp } from '$lib/app/state.svelte';

	let {
		selected,
		exclude = [],
		onChange
	}: {
		selected: number[];
		/** People who cannot be picked. */
		exclude?: number[];
		onChange: (selected: number[]) => void;
	} = $props();

	const { family } = getApp();
	let query = $state('');

	/** Ignores case and accents, so that "jozsef" finds "József". */
	const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

	// In any order, as not everyone types the family name first.
	const words = $derived(plain(query).split(/\s+/).filter(Boolean));

	const people = $derived(
		family.people
			.filter((person) => !exclude.includes(person.id))
			.filter((person) => {
				const name = plain(personName(person));
				return words.every((word) => name.includes(word));
			})
			.sort(
				(a, b) =>
					Number(b.id === family.userId) - Number(a.id === family.userId) ||
					personName(a).localeCompare(personName(b))
			)
	);

	const toggle = (id: number) =>
		onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
</script>

<input
	type="search"
	class="input input-bordered w-full"
	placeholder={search_people()}
	aria-label={search_people()}
	bind:value={query}
/>
<ul class="mt-1 max-h-48 overflow-y-auto overscroll-contain">
	{#each people as person (person.id)}
		<li>
			<label
				class="hover:bg-base-200 rounded-field flex min-h-11 cursor-pointer items-center gap-2 px-2"
			>
				<input
					type="checkbox"
					class="checkbox checkbox-sm checkbox-primary"
					checked={selected.includes(person.id)}
					onchange={() => toggle(person.id)}
				/>
				<PersonAvatar {person} size="h-7 w-7 text-xs" />
				<span class="min-w-0 flex-1 truncate">
					{personName(person)}
					{#if person.id === family.userId}<span class="opacity-60">({me()})</span>{/if}
				</span>
				<span class="text-xs opacity-60">{person.born?.slice(0, 4) ?? ''}</span>
			</label>
		</li>
	{/each}
</ul>
