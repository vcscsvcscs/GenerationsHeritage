<script lang="ts">
	import { onMount } from 'svelte';
	import { mdiMagnify, mdiPlus, mdiSilverwareForkKnife } from '@mdi/js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { getApp } from '$lib/app/state.svelte';
	import Icon from '$lib/Icon.svelte';
	import { localized } from '$lib/localized';
	import {
		all_categories,
		category,
		cookbook,
		everyone,
		loading,
		new_recipe,
		no_recipes,
		no_recipes_hint,
		no_recipes_match,
		recipes as recipesLabel,
		recipes_all,
		recipes_found,
		recipes_intro,
		recipes_liked,
		recipes_mine,
		recipes_of,
		reset_filters,
		retry,
		search_recipes,
		sort_by,
		sort_name,
		sort_newest,
		sort_rating,
		title
	} from '$lib/paraglide/messages';
	import { getPersonRecipes } from '$lib/recipe/api';
	import { errorMessage } from '$lib/recipe/errors';
	import {
		emptyFilter,
		filterRecipes,
		SORTS,
		toLibrary,
		VIEWS,
		type LibraryRecipe
	} from '$lib/recipe/library';
	import { personName } from '$lib/recipe/model';
	import RecipeCard from '$lib/recipe/RecipeCard.svelte';

	const { family, recipes: store } = getApp();
	const VIEW_LABELS = { all: recipes_all, mine: recipes_mine, liked: recipes_liked };
	const SORT_LABELS = { newest: sort_newest, name: sort_name, rating: sort_rating };

	/** Whose recipes are shown, or null for the whole family. In the url, as the family tree links to it. */
	const personId = $derived.by(() => {
		const id = Number(page.url.searchParams.get('person') || NaN);
		return Number.isInteger(id) ? id : null;
	});
	let ofPerson: { id: number; recipes: LibraryRecipe[]; failure: number | null } | undefined =
		$state.raw();
	let attempt = $state(0);

	const people = $derived(
		[...family.people].sort((a, b) => personName(a).localeCompare(personName(b)))
	);
	const current = $derived(ofPerson?.id === personId ? ofPerson : undefined);
	const ready = $derived(personId === null ? store.loaded : current !== undefined);
	const failure = $derived(personId === null ? store.failure : (current?.failure ?? null));
	const source = $derived(
		personId === null
			? store.recipes
			: // Only the cookbook tells who added a recipe.
				(current?.recipes ?? []).map((r) => ({ ...r, addedBy: store.find(r.id)?.addedBy }))
	);
	const shown = $derived(filterRecipes(source, store.mine, store.filter));
	const filtered = $derived(
		personId !== null ||
			store.filter.view !== 'all' ||
			store.filter.query.trim() !== '' ||
			store.filter.category !== ''
	);

	onMount(() => void store.load());

	$effect(() => {
		const id = personId;
		void attempt;
		if (id === null) return;
		let outdated = false;
		void getPersonRecipes(id).then((result) => {
			if (outdated) return;
			ofPerson = {
				id,
				recipes: result.ok ? toLibrary(result.data.entries) : [],
				failure: result.ok ? null : result.status
			};
		});
		return () => (outdated = true);
	});

	const showPerson = (id: string) =>
		goto(localized('/recipes') + (id ? `?person=${id}` : ''), {
			replaceState: true,
			keepFocus: true,
			noScroll: true
		});

	function reset() {
		store.filter = { ...emptyFilter(), sort: store.filter.sort };
		if (personId !== null) void showPerson('');
	}
</script>

<svelte:head>
	<title>{title({ page: recipesLabel() })}</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto flex max-w-6xl flex-col gap-5 p-4 pb-24 lg:px-6 lg:pt-8">
		<header class="flex flex-wrap items-end justify-between gap-3">
			<div>
				<h1 class="text-2xl font-bold">{cookbook()}</h1>
				<p class="text-base-content/75">{recipes_intro()}</p>
			</div>
			<a
				class="btn btn-primary"
				href="/recipes/new{personId !== null && family.manages(personId)
					? `?person=${personId}`
					: ''}"
			>
				<Icon path={mdiPlus} />
				{new_recipe()}
			</a>
		</header>

		<section class="flex flex-col gap-3" aria-label={search_recipes()}>
			<div class="flex flex-col gap-3 md:flex-row">
				<label class="input w-full md:flex-1">
					<Icon path={mdiMagnify} class="h-5 w-5 opacity-60" />
					<input
						type="search"
						placeholder={search_recipes()}
						aria-label={search_recipes()}
						bind:value={store.filter.query}
					/>
				</label>
				<div
					class="tabs tabs-box bg-base-100 border-base-300 h-10 flex-nowrap items-center border p-0.5 shadow-none"
				>
					{#each VIEWS as view (view)}
						<input
							type="radio"
							name="view"
							class="tab checked:bg-primary/10 checked:text-primary h-full flex-1 px-4 whitespace-nowrap shadow-none! checked:font-semibold"
							aria-label={VIEW_LABELS[view]()}
							value={view}
							bind:group={store.filter.view}
						/>
					{/each}
				</div>
			</div>
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
				<label class="select w-full">
					<span class="label">{category()}</span>
					<select bind:value={store.filter.category}>
						<option value="">{all_categories()}</option>
						{#each store.categories as name (name)}
							<option value={name}>{name}</option>
						{/each}
					</select>
				</label>
				<label class="select w-full">
					<span class="label">{recipes_of()}</span>
					<select
						value={personId === null ? '' : String(personId)}
						onchange={(event) => void showPerson(event.currentTarget.value)}
					>
						<option value="">{everyone()}</option>
						{#each people as person (person.id)}
							<option value={String(person.id)}>{personName(person)}</option>
						{/each}
					</select>
				</label>
				<label class="select w-full">
					<span class="label">{sort_by()}</span>
					<select bind:value={store.filter.sort}>
						{#each SORTS as sort (sort)}
							<option value={sort}>{SORT_LABELS[sort]()}</option>
						{/each}
					</select>
				</label>
			</div>
		</section>

		{#if failure !== null}
			<div class="alert alert-error alert-soft" role="alert">
				<span class="flex-1">{errorMessage(failure)}</span>
				<button
					class="btn btn-sm"
					onclick={() => {
						void store.load();
						attempt += 1;
					}}
				>
					{retry()}
				</button>
			</div>
		{/if}

		{#if !ready}
			<div
				class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
				role="status"
				aria-label={loading()}
			>
				{#each { length: 6 } as _}
					<div class="skeleton h-72"></div>
				{/each}
			</div>
		{:else if shown.length > 0}
			<div class="flex min-h-8 items-center justify-between gap-2">
				<p class="text-base-content/75 text-sm" role="status">
					{recipes_found({ count: shown.length })}
				</p>
				{#if filtered}
					<button class="btn btn-ghost btn-sm" onclick={reset}>{reset_filters()}</button>
				{/if}
			</div>
			<ul class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{#each shown as recipe (recipe.id)}
					<li><RecipeCard {recipe} mine={store.mine.get(recipe.id)} /></li>
				{/each}
			</ul>
		{:else if failure === null}
			<div
				class="card card-border border-base-300 bg-base-100 flex flex-col items-center gap-3 px-4 py-16 text-center"
			>
				<Icon path={mdiSilverwareForkKnife} class="text-base-content/30 h-12 w-12" />
				{#if filtered}
					<p>{no_recipes_match()}</p>
					<button class="btn" onclick={reset}>{reset_filters()}</button>
				{:else}
					<div>
						<p class="font-semibold">{no_recipes()}</p>
						<p class="text-base-content/75">{no_recipes_hint()}</p>
					</div>
					<a class="btn btn-primary" href="/recipes/new"><Icon path={mdiPlus} />{new_recipe()}</a>
				{/if}
			</div>
		{/if}
	</div>
</div>
