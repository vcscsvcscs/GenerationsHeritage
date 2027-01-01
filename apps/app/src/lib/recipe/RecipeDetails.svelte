<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import {
		mdiCheck,
		mdiContentCopy,
		mdiDelete,
		mdiHeart,
		mdiHeartOutline,
		mdiMapMarker,
		mdiPencil,
		mdiPrinter
	} from '@mdi/js';
	import { beforeNavigate, goto } from '$app/navigation';
	import { getApp } from '$lib/app/state.svelte';
	import Comments from '$lib/comments/Comments.svelte';
	import { recipeComments } from '$lib/comments/api';
	import Dialog from '$lib/Dialog.svelte';
	import Icon from '$lib/Icon.svelte';
	import { localized } from '$lib/localized';
	import MediaGallery from '$lib/media/MediaGallery.svelte';
	import { createMediaSession } from '$lib/media/mediaSession';
	import { uploadMedia } from '$lib/media/uploadMedia';
	import {
		added_by,
		cancel,
		cookbook,
		copied,
		copy_ingredients,
		delete_action,
		delete_recipe,
		delete_recipe_confirm,
		edit,
		ingredients,
		instructions,
		like,
		liked as likedLabel,
		loading,
		my_rating,
		notes,
		photos as photosLabel,
		print,
		rate_stars,
		rating_likes,
		recipe as recipeLabel,
		recipe_photos_failed,
		save,
		title,
		unsaved_changes
	} from '$lib/paraglide/messages';
	import type { ApiResult } from '$lib/api/call';
	import { deleteRecipe, getRecipe, updateRecipe } from './api';
	import { errorMessage } from './errors';
	import { personName } from '$lib/name';
	import { canEdit as entryCanEdit, cleanDraft, photoUrls, savedMatches, toDraft } from './model';
	import type { RecipeProperties } from './model';
	import PersonAvatar from './PersonAvatar.svelte';
	import RecipeFields from './RecipeFields.svelte';
	import RecipeVariations from './RecipeVariations.svelte';

	type Photos = NonNullable<RecipeProperties['photos']>;

	/** Read once: wrap this component in a key block to show another recipe. */
	let { id }: { id: number } = $props();

	const { recipes: store, userId } = getApp();
	const known = store.find(id);
	let details: RecipeProperties | undefined = $state.raw(known?.props);
	let canEdit = $state(known?.canEdit ?? false);
	let error: string | null = $state(null);
	let editing = $state(false);
	let confirmingDelete = $state(false);
	let busy = $state(false);
	let uploads = $state(0);
	let draft = $state(toDraft(null));
	let photos: Photos = $state.raw([]);
	let shownPhoto = $state(0);
	let justCopied = $state(false);
	/** Set before leaving on purpose, when there is nothing left to ask about. */
	let leaving = false;

	const mediaSession = createMediaSession({ type: 'recipe', id });
	const working = $derived(busy || uploads > 0);
	const addedBy = $derived(store.find(id)?.addedBy);
	const mine = $derived(store.mine.get(id));
	const pictures = $derived((details?.photos ?? []).filter((photo) => photo.url));
	const photosFailed = store.photosFailed === id;
	store.photosFailed = undefined;

	onMount(async () => {
		if (!store.loaded) void store.load();
		const result = await getRecipe(id);
		// Started editing what was known already: do not change it underneath.
		if (editing) return;
		if (result.ok && result.data.recipe?.Id !== undefined) {
			details = result.data.recipe.Props ?? {};
			canEdit = entryCanEdit(result.data);
		} else {
			error = errorMessage(result.ok ? 404 : result.status);
			details = undefined;
		}
	});

	const changed = () =>
		editing &&
		(JSON.stringify(draft) !== JSON.stringify(toDraft(details)) ||
			JSON.stringify(photos) !== JSON.stringify(details?.photos ?? []));

	beforeNavigate((navigation) => {
		if (leaving) return;
		if (working && editing) navigation.cancel();
		else if (changed() && (navigation.willUnload || !confirm(unsaved_changes())))
			navigation.cancel();
	});
	// Uploads that were never saved would stay in storage forever.
	onDestroy(() => void mediaSession.dispose());

	function startEdit() {
		draft = toDraft(details);
		photos = [...(details?.photos ?? [])];
		error = null;
		editing = true;
	}

	function stopEdit() {
		if (working || (changed() && !confirm(unsaved_changes()))) return;
		void mediaSession.discard();
		error = null;
		editing = false;
	}

	async function uploadPhoto(
		file: File,
		onProgress?: (fraction: number) => void,
		signal?: AbortSignal
	): Promise<string> {
		uploads += 1;
		try {
			const url = await uploadMedia(
				{ type: 'recipe', id },
				file,
				undefined,
				onProgress,
				signal ? AbortSignal.any([signal, mediaSession.signal]) : mediaSession.signal
			);
			mediaSession.trackUpload(url);
			return url;
		} finally {
			uploads -= 1;
		}
	}

	async function finishSave(saved: RecipeProperties) {
		details = saved;
		editing = false;
		shownPhoto = 0;
		void store.load();
		await mediaSession.commit(photoUrls(saved));
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (working || draft.name.trim() === '') return;
		busy = true;
		error = null;
		const updated: RecipeProperties = { ...details, ...cleanDraft(draft), photos };
		const result = await updateRecipe(id, updated);
		if (result.ok) {
			await finishSave(updated);
		} else if (result.status === 0) {
			// Network error: the response may have been lost after the server applied the change.
			// Decide from what the server actually stores, never from the lost response.
			const stored = await getRecipe(id);
			if (stored.ok && savedMatches(stored.data.recipe?.Props, updated)) {
				await finishSave(stored.data.recipe!.Props!);
			} else {
				// Not applied, or unknown: stay in the editor and keep every upload.
				error = errorMessage(0);
			}
		} else {
			error = errorMessage(result.status);
		}
		busy = false;
	}

	/** Runs a request and shows its failure. */
	async function run<T>(request: () => Promise<ApiResult<T>>): Promise<ApiResult<T> | null> {
		if (working) return null;
		busy = true;
		error = null;
		const result = await request();
		busy = false;
		if (!result.ok) error = errorMessage(result.status);
		return result;
	}

	async function leave() {
		leaving = true;
		await goto(localized('/recipes'), { replaceState: true });
	}

	async function toggleLike() {
		const result = await run(() => store.toggleLike(id));
		if (result?.ok && result.data?.deleted_recipe !== undefined) await leave();
	}

	async function remove() {
		// A soft delete: stored photos are kept so the recipe can be restored.
		const result = await run(() => deleteRecipe(id));
		confirmingDelete = false;
		if (!result || (!result.ok && result.status !== 404)) return;
		void store.load();
		await leave();
	}

	async function copyIngredients() {
		try {
			await navigator.clipboard.writeText((details?.ingredients ?? []).join('\n'));
			justCopied = true;
			setTimeout(() => (justCopied = false), 2000);
		} catch (e) {
			console.error('Could not copy the ingredients', e);
			error = errorMessage(0);
		}
	}
</script>

<svelte:head>
	<title>{title({ page: details?.name ?? recipeLabel() })}</title>
</svelte:head>

<div class="h-full overflow-y-auto print:h-auto print:overflow-visible">
	<div class="mx-auto flex max-w-5xl flex-col gap-4 p-4 pb-24 lg:px-6 lg:pt-6">
		<nav class="breadcrumbs py-0 text-sm print:hidden">
			<ul>
				<li><a href="/recipes">{cookbook()}</a></li>
				<li aria-current="page"><span class="truncate">{details?.name ?? recipeLabel()}</span></li>
			</ul>
		</nav>

		{#if photosFailed}
			<div class="alert alert-warning alert-soft" role="status">{recipe_photos_failed()}</div>
		{/if}
		{#if error}
			<div class="alert alert-error alert-soft" role="alert">{error}</div>
		{/if}

		{#if details === undefined}
			{#if !error}
				<div class="skeleton h-96" role="status" aria-label={loading()}></div>
			{/if}
		{:else if editing}
			<form class="card card-border border-base-300 bg-base-100" onsubmit={submit}>
				<div class="card-body gap-5">
					<h1 class="text-2xl font-bold">{edit()}: {details.name ?? recipeLabel()}</h1>
					<RecipeFields bind:draft categories={store.categories} />
				</div>
				<div class="px-6 pb-6">
					<MediaGallery
						photosOnly
						editorMode
						{photos}
						onChange={(field, items) => {
							if (field === 'photos') photos = items;
						}}
						onRemoveMedia={mediaSession.markRemoved}
						upload={uploadPhoto}
					/>
				</div>
				<footer
					class="bg-base-100 border-base-300 rounded-b-box sticky bottom-0 z-5 flex justify-end gap-2 border-t px-6 py-3"
				>
					<button type="button" class="btn btn-ghost" onclick={stopEdit} disabled={working}>
						{cancel()}
					</button>
					<button class="btn btn-primary" disabled={working || draft.name.trim() === ''}>
						{#if busy}<span class="loading loading-spinner loading-sm"></span>{/if}
						{save()}
					</button>
				</footer>
			</form>
		{:else}
			<article class="flex flex-col gap-4">
				<div class="card card-border border-base-300 bg-base-100 overflow-hidden md:flex-row">
					{#if pictures.length > 0}
						<div class="flex flex-col md:w-1/2">
							<img
								src={pictures[shownPhoto]?.url}
								alt={pictures[shownPhoto]?.description || details.name || photosLabel()}
								class="aspect-[4/3] w-full flex-1 object-cover"
							/>
							{#if pictures.length > 1}
								<div class="flex gap-2 overflow-x-auto p-2 print:hidden">
									{#each pictures as picture, i (picture.url)}
										<button
											type="button"
											class={[
												'rounded-field h-14 w-14 shrink-0 cursor-pointer overflow-hidden border-2',
												i === shownPhoto ? 'border-primary' : 'border-transparent'
											]}
											aria-label="{photosLabel()} {i + 1}"
											aria-pressed={i === shownPhoto}
											onclick={() => (shownPhoto = i)}
										>
											<img src={picture.url} alt="" class="h-full w-full object-cover" />
										</button>
									{/each}
								</div>
							{/if}
						</div>
					{/if}
					<div class="card-body flex-1 gap-4">
						<div class="flex flex-wrap items-center gap-2 text-sm">
							{#if details.category}
								<span class="badge badge-soft badge-primary">{details.category}</span>
							{/if}
							{#if details.origin}
								<span class="text-base-content/75 flex items-center gap-1">
									<Icon path={mdiMapMarker} class="h-4 w-4" />
									{details.origin}
								</span>
							{/if}
						</div>
						<h1 class="wrap-anywhere text-3xl font-bold text-balance">
							{details.name ?? recipeLabel()}
						</h1>
						{#if details.description}
							<p class="whitespace-pre-line">{details.description}</p>
						{/if}
						{#if addedBy}
							<p class="text-base-content/75 flex items-center gap-2 text-sm">
								<PersonAvatar person={addedBy} size="h-7 w-7 text-xs" />
								{added_by({ name: personName(addedBy) })}
							</p>
						{/if}

						<div class="mt-auto flex flex-col gap-4 print:hidden">
							<fieldset disabled={working}>
								<legend class="text-sm font-semibold">{my_rating()}</legend>
								<div class="rating mt-1">
									{#if !mine?.rating}
										<input
											type="radio"
											name="rating"
											class="rating-hidden"
											aria-hidden="true"
											tabindex="-1"
											checked
										/>
									{/if}
									{#each [1, 2, 3, 4, 5] as star (star)}
										<input
											type="radio"
											name="rating"
											class="mask mask-star-2 bg-accent"
											aria-label={rate_stars({ number: star })}
											checked={mine?.rating === star}
											onclick={(event) => {
												// Shown as chosen once it is saved.
												event.preventDefault();
												void run(() => store.rate(id, star));
											}}
										/>
									{/each}
								</div>
								{#if !mine?.liked}
									<p class="text-base-content/70 text-xs">{rating_likes()}</p>
								{/if}
							</fieldset>
							<div class="flex flex-wrap gap-2">
								<button
									type="button"
									class={['btn btn-sm', mine?.liked && 'btn-soft btn-secondary']}
									aria-pressed={mine?.liked === true}
									disabled={working}
									onclick={toggleLike}
								>
									<Icon path={mine?.liked ? mdiHeart : mdiHeartOutline} />
									{mine?.liked ? likedLabel() : like()}
								</button>
								<button type="button" class="btn btn-sm" onclick={() => window.print()}>
									<Icon path={mdiPrinter} />
									{print()}
								</button>
								{#if canEdit}
									<button type="button" class="btn btn-sm" onclick={startEdit} disabled={working}>
										<Icon path={mdiPencil} />
										{edit()}
									</button>
									<button
										type="button"
										class="btn btn-ghost btn-sm text-error"
										disabled={working}
										onclick={() => (confirmingDelete = true)}
									>
										<Icon path={mdiDelete} />
										{delete_action()}
									</button>
								{/if}
							</div>
						</div>
					</div>
				</div>

				<div class="grid items-start gap-4 md:grid-cols-[2fr_3fr]">
					<section class="card card-border border-base-300 bg-base-100">
						<div class="card-body gap-3">
							<div class="flex min-h-8 items-center justify-between gap-2">
								<h2 class="card-title">{ingredients()}</h2>
								{#if details.ingredients?.length}
									<button
										type="button"
										class="btn btn-ghost btn-sm print:hidden"
										onclick={copyIngredients}
									>
										<Icon path={justCopied ? mdiCheck : mdiContentCopy} class="h-4 w-4" />
										{justCopied ? copied() : copy_ingredients()}
									</button>
								{/if}
							</div>
							<span class="sr-only" role="status">{justCopied ? copied() : ''}</span>
							{#if details.ingredients?.length}
								<!-- Ticked off while cooking, not stored. -->
								<ul>
									{#each details.ingredients as item}
										<li>
											<label
												class="has-checked:text-base-content/60 flex cursor-pointer items-start gap-3 py-1.5 has-checked:line-through"
											>
												<input
													type="checkbox"
													class="checkbox checkbox-sm checkbox-primary mt-0.5"
												/>
												<span class="wrap-anywhere min-w-0">{item}</span>
											</label>
										</li>
									{/each}
								</ul>
							{:else}
								<p class="text-base-content/70">–</p>
							{/if}
						</div>
					</section>

					<section class="card card-border border-base-300 bg-base-100">
						<div class="card-body gap-3">
							<h2 class="card-title min-h-8">{instructions()}</h2>
							{#if details.instructions?.length}
								<ol class="flex flex-col gap-4">
									{#each details.instructions as step, i}
										<li class="flex gap-3">
											<span
												class="bg-primary text-primary-content flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
												aria-hidden="true">{i + 1}</span
											>
											<p class="wrap-anywhere min-w-0 pt-0.5 whitespace-pre-line">{step}</p>
										</li>
									{/each}
								</ol>
							{:else}
								<p class="text-base-content/70">–</p>
							{/if}
							{#if details.notes}
								<div class="bg-base-200 rounded-field mt-2 p-4">
									<h3 class="text-sm font-semibold">{notes()}</h3>
									<p class="whitespace-pre-line">{details.notes}</p>
								</div>
							{/if}
						</div>
					</section>
				</div>

				<div class="card card-border border-base-300 bg-base-100 print:hidden">
					<div class="card-body">
						<RecipeVariations
							recipeId={id}
							baseProps={details}
							onOpen={(variation) => void goto(localized(`/recipes/${variation}`))}
						/>
					</div>
				</div>
				<div class="card card-border border-base-300 bg-base-100 print:hidden">
					<div class="card-body"><Comments source={recipeComments(id, userId)} /></div>
				</div>
			</article>
		{/if}
	</div>
</div>

{#if confirmingDelete}
	<Dialog title={delete_recipe()} onClose={() => (confirmingDelete = false)}>
		<p>{delete_recipe_confirm()}</p>
		{#snippet actions()}
			<button class="btn btn-ghost" onclick={() => (confirmingDelete = false)}>{cancel()}</button>
			<button class="btn btn-error" onclick={remove} disabled={working}>{delete_action()}</button>
		{/snippet}
	</Dialog>
{/if}
