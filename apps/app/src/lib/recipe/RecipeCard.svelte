<script lang="ts">
	import { mdiHeart, mdiMapMarker, mdiSilverwareForkKnife, mdiStar } from '@mdi/js';
	import Icon from '$lib/Icon.svelte';
	import { liked, my_rating, recipe as recipeLabel } from '$lib/paraglide/messages';
	import type { LibraryRecipe, Mine } from './library';
	import { personName } from '$lib/name';
	import { thumbnailUrl } from './model';
	import PersonAvatar from './PersonAvatar.svelte';

	let { recipe, mine }: { recipe: LibraryRecipe; mine?: Mine } = $props();

	const photo = $derived(thumbnailUrl(recipe.props));
</script>

<a
	href="/recipes/{recipe.id}"
	class="card card-border border-base-300 bg-base-100 hover:border-primary focus-visible:outline-primary h-full overflow-hidden transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
>
	<figure class="bg-base-200 relative aspect-[16/10] w-full">
		{#if photo}
			<img src={photo} alt="" class="h-full w-full object-cover" loading="lazy" />
		{:else}
			<Icon path={mdiSilverwareForkKnife} class="text-base-content/25 h-12 w-12" />
		{/if}
		{#if mine?.liked}
			<span class="bg-base-100 text-secondary absolute top-2 right-2 rounded-full p-1.5 shadow-sm">
				<Icon path={mdiHeart} class="h-4 w-4" label={liked()} />
			</span>
		{/if}
	</figure>
	<div class="card-body gap-2 p-4">
		<div class="flex items-start justify-between gap-2">
			<h2 class="wrap-anywhere line-clamp-2 min-w-0 font-semibold">
				{recipe.props.name ?? recipeLabel()}
			</h2>
			{#if mine?.rating}
				<span class="flex shrink-0 items-center gap-0.5 text-sm font-semibold tabular-nums">
					<Icon path={mdiStar} class="text-accent h-4 w-4" label={my_rating()} />
					{mine.rating}
				</span>
			{/if}
		</div>
		{#if recipe.props.description}
			<p class="text-base-content/75 line-clamp-2 text-sm">{recipe.props.description}</p>
		{/if}
		<div class="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs">
			{#if recipe.props.category}
				<span class="badge badge-soft badge-primary badge-sm max-w-full truncate">
					{recipe.props.category}
				</span>
			{/if}
			{#if recipe.props.origin}
				<span class="text-base-content/75 flex min-w-0 items-center gap-0.5">
					<Icon path={mdiMapMarker} class="h-3.5 w-3.5" />
					<span class="truncate">{recipe.props.origin}</span>
				</span>
			{/if}
			{#if recipe.addedBy}
				<span class="text-base-content/75 ml-auto flex min-w-0 items-center gap-1.5">
					<PersonAvatar person={recipe.addedBy} />
					<span class="truncate">{personName(recipe.addedBy)}</span>
				</span>
			{/if}
		</div>
	</div>
</a>
