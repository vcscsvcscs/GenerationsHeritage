<script lang="ts">
	import { fade } from 'svelte/transition';
	import {
		cancel,
		close,
		create,
		created_recipes,
		favourite,
		liked_recipes,
		loading,
		name,
		new_recipe,
		no_recipes,
		recipe_action_failed,
		recipe_load_failed,
		recipe_name_required,
		recipes
	} from '$lib/paraglide/messages';
	import RecipeModal from './RecipeModal.svelte';
	import {
		createRecipe,
		fetchPersonRecipes,
		groupRecipeEntries,
		isFavourite,
		type RecipeEntry
	} from './recipes';

	let {
		personId,
		closeModal = () => {}
	}: {
		personId: number;
		closeModal?: () => void;
	} = $props();

	let entries: RecipeEntry[] | null = $state(null);
	let loadFailed = $state(false);
	let creating = $state(false);
	let newName = $state('');
	let saving = $state(false);
	let open: { id: number; likes: RecipeEntry['likes']; edit: boolean } | null = $state(null);

	const groups = $derived(groupRecipeEntries(entries ?? []));

	async function refresh() {
		const result = await fetchPersonRecipes(personId);
		loadFailed = result === null;
		if (result !== null) entries = result;
	}

	$effect(() => {
		void refresh();
	});

	async function create_() {
		if (newName.trim() === '') {
			alert(recipe_name_required());
			return;
		}
		saving = true;
		const id = await createRecipe(personId, { name: newName.trim() });
		saving = false;
		if (id === null) {
			alert(recipe_action_failed());
			return;
		}
		newName = '';
		creating = false;
		open = { id, likes: null, edit: true };
		void refresh();
	}

	const sections = $derived([
		{ title: created_recipes(), items: groups.created },
		{ title: liked_recipes(), items: groups.liked }
	]);
</script>

<div class="modal modal-open z-10" transition:fade>
	<div class="modal-box max-h-screen w-full max-w-3xl overflow-y-auto">
		<div class="bg-base-100 sticky top-0 z-7">
			<div class="flex items-center justify-between p-2">
				<h3 class="text-lg font-bold">{recipes()}</h3>
				<div class="space-x-2">
					<button class="btn btn-accent btn-sm" onclick={() => (creating = !creating)}>
						+ {new_recipe()}
					</button>
					<button class="btn btn-error btn-sm" onclick={closeModal}>{close()}</button>
				</div>
			</div>
			<div class="divider"></div>
		</div>

		{#if creating}
			<div class="mb-4 flex items-end gap-2">
				<label class="form-control w-full">
					<span class="label-text font-bold">{name()}</span>
					<input
						type="text"
						class="input input-bordered input-sm w-full"
						bind:value={newName}
						onkeydown={(e) => e.key === 'Enter' && create_()}
					/>
				</label>
				<button class="btn btn-accent btn-sm" disabled={saving} onclick={create_}>{create()}</button
				>
				<button class="btn btn-secondary btn-sm" onclick={() => (creating = false)}
					>{cancel()}</button
				>
			</div>
		{/if}

		{#if loadFailed}
			<p class="text-error">{recipe_load_failed()}</p>
		{:else if entries === null}
			<p>{loading()}</p>
		{:else if entries.length === 0}
			<p class="text-sm text-gray-700">{no_recipes()}</p>
		{:else}
			{#each sections as section}
				{#if section.items.length}
					<div class="divider">{section.title}</div>
					<ul class="flex flex-col gap-2">
						{#each section.items as entry (entry.id)}
							<li>
								<button
									class="card bg-base-200 hover:bg-base-300 w-full cursor-pointer flex-row items-center gap-3 p-2 text-left"
									onclick={() => (open = { id: entry.id, likes: entry.likes, edit: false })}
								>
									{#if entry.props.photos?.[0]?.url}
										<img
											src={entry.props.photos[0].url}
											alt={entry.props.name ?? ''}
											class="h-16 w-16 rounded-lg object-cover"
										/>
									{:else}
										<div class="bg-base-300 h-16 w-16 rounded-lg"></div>
									{/if}
									<div class="flex-1">
										<div class="font-bold">{entry.props.name}</div>
										<div class="text-sm text-gray-700">{entry.props.category ?? ''}</div>
									</div>
									{#if isFavourite(entry)}
										<span class="badge badge-primary">{favourite()}</span>
									{/if}
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			{/each}
		{/if}
	</div>
</div>

{#if open}
	{#key open.id}
		<RecipeModal
			recipeId={open.id}
			{personId}
			likes={open.likes}
			startInEditor={open.edit}
			onChanged={refresh}
			closeModal={() => {
				open = null;
				void refresh();
			}}
		/>
	{/key}
{/if}
