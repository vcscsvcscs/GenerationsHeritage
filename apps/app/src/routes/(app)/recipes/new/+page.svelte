<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { mdiClose, mdiImagePlus } from '@mdi/js';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { getApp } from '$lib/app/state.svelte';
	import Icon from '$lib/Icon.svelte';
	import { localized } from '$lib/localized';
	import { MAX_IMAGE_SIZE_LABEL, maxUploadSize } from '$lib/media/mediaLimits';
	import { createMediaSession } from '$lib/media/mediaSession';
	import { ACCEPT_IMAGE, isAllowedMediaType } from '$lib/media/mediaTypes';
	import { uploadMedia } from '$lib/media/uploadMedia';
	import {
		add_photos,
		cancel,
		cookbook,
		file_empty,
		file_too_large,
		max_file_size,
		new_recipe,
		photos as photosLabel,
		recipe_whose,
		remove,
		save,
		title,
		unsaved_changes,
		unsupported_file_type
	} from '$lib/paraglide/messages';
	import { createRecipe, updateRecipe } from '$lib/recipe/api';
	import { errorMessage } from '$lib/recipe/errors';
	import { personName } from '$lib/name';
	import { cleanDraft, emptyDraft } from '$lib/recipe/model';
	import RecipeFields from '$lib/recipe/RecipeFields.svelte';

	const { family, recipes: store } = getApp();

	type Picked = { file: File; preview: string };

	let draft = $state(emptyDraft());
	/** A recipe can only be added to a profile the user manages. */
	const people = $derived(
		family.people
			.filter((person) => family.manages(person.id))
			.sort((a, b) => Number(b.id === family.userId) - Number(a.id === family.userId))
	);
	const asked = Number(page.url.searchParams.get('person') || family.userId);
	let chosen = $state(asked);
	const owner = $derived(people.some(({ id }) => id === chosen) ? chosen : family.userId);
	let photos: Picked[] = $state.raw([]);
	let progress = $state(0);
	let busy = $state(false);
	let done = false;
	let error: string | null = $state(null);

	const blank = JSON.stringify(emptyDraft());
	const dirty = () => photos.length > 0 || JSON.stringify(draft) !== blank;

	// The categories to choose from, if this page was opened first.
	onMount(() => {
		if (!store.loaded) void store.load();
	});
	onDestroy(() => photos.forEach(({ preview }) => URL.revokeObjectURL(preview)));

	beforeNavigate((navigation) => {
		if (done) return;
		if (busy) navigation.cancel();
		else if (dirty() && (navigation.willUnload || !confirm(unsaved_changes()))) navigation.cancel();
	});

	function pick(event: Event & { currentTarget: HTMLInputElement }) {
		error = null;
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		// Checked now, as the upload only starts once the recipe is saved.
		const accepted = files.filter((file) => {
			const problem =
				file.size === 0
					? file_empty()
					: file.size > maxUploadSize('image')
						? file_too_large()
						: !isAllowedMediaType(file.type, 'image')
							? unsupported_file_type()
							: null;
			if (problem) error = `${file.name}: ${problem}`;
			return !problem;
		});
		photos = [...photos, ...accepted.map((file) => ({ file, preview: URL.createObjectURL(file) }))];
	}

	function drop(photo: Picked) {
		URL.revokeObjectURL(photo.preview);
		photos = photos.filter((other) => other !== photo);
	}

	/** Photos belong to a stored recipe, so they follow once it has an id. Tells if all were saved. */
	async function savePhotos(id: number, recipe: ReturnType<typeof cleanDraft>): Promise<boolean> {
		const session = createMediaSession({ type: 'recipe', id });
		const uploaded: { url: string; name: string }[] = [];
		for (const [index, { file }] of photos.entries()) {
			try {
				const url = await uploadMedia({ type: 'recipe', id }, file, undefined, (fraction) => {
					progress = (index + fraction) / photos.length;
				});
				session.trackUpload(url);
				uploaded.push({ url, name: file.name });
			} catch (e) {
				console.error('Could not upload a photo of the recipe', e);
			}
		}
		if (uploaded.length === 0) return false;
		const result = await updateRecipe(id, { ...recipe, photos: uploaded });
		if (result.ok) return uploaded.length === photos.length;
		// Without an answer the photos may be in use already, so they are only deleted after a refusal.
		if (result.status !== 0) await session.discard();
		return false;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || draft.name.trim() === '') return;
		busy = true;
		error = null;
		const recipe = cleanDraft(draft);
		const result = await createRecipe(owner, recipe, { favourite: true, like_it: true });
		if (!result.ok) {
			error = errorMessage(result.status);
			busy = false;
			return;
		}
		const id = result.data?.recipe?.Id;
		// From here on the recipe exists: staying could only add it twice.
		if (id !== undefined && photos.length > 0 && !(await savePhotos(id, recipe))) {
			store.photosFailed = id;
		}
		done = true;
		void store.load();
		await goto(localized(id === undefined ? '/recipes' : `/recipes/${id}`), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{title({ page: new_recipe() })}</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<form class="mx-auto flex max-w-3xl flex-col gap-4 p-4 lg:pt-6" onsubmit={submit}>
		<nav class="breadcrumbs py-0 text-sm">
			<ul>
				<li><a href="/recipes">{cookbook()}</a></li>
				<li aria-current="page">{new_recipe()}</li>
			</ul>
		</nav>
		<h1 class="text-2xl font-bold">{new_recipe()}</h1>

		<div class="card card-border border-base-300 bg-base-100">
			<div class="card-body gap-5">
				{#if people.length > 1}
					<div class="fieldset py-0">
						<label class="label" for="owner">{recipe_whose()}</label>
						<select
							id="owner"
							class="select w-full"
							value={owner}
							onchange={(event) => (chosen = Number(event.currentTarget.value))}
						>
							{#each people as person (person.id)}
								<option value={person.id}>{personName(person)}</option>
							{/each}
						</select>
					</div>
				{/if}

				<RecipeFields bind:draft categories={store.categories} />

				<fieldset class="flex flex-col gap-2">
					<legend class="mb-2 font-semibold">{photosLabel()}</legend>
					<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
						{#each photos as photo (photo.preview)}
							<div class="relative">
								<img
									src={photo.preview}
									alt={photo.file.name}
									class="rounded-field aspect-square w-full object-cover"
								/>
								<button
									type="button"
									class="btn btn-circle btn-neutral btn-xs absolute top-1 right-1"
									aria-label="{remove()}: {photo.file.name}"
									disabled={busy}
									onclick={() => drop(photo)}
								>
									<Icon path={mdiClose} class="h-4 w-4" />
								</button>
							</div>
						{/each}
						<label
							class="border-base-content/30 hover:border-primary focus-within:outline-primary rounded-field flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 border border-dashed p-2 text-center text-sm focus-within:outline-2"
						>
							<Icon path={mdiImagePlus} class="h-7 w-7 opacity-70" />
							{add_photos()}
							<span class="text-base-content/70 text-xs">
								{max_file_size({ size: MAX_IMAGE_SIZE_LABEL })}
							</span>
							<input
								type="file"
								class="sr-only"
								accept={ACCEPT_IMAGE}
								multiple
								disabled={busy}
								onchange={pick}
							/>
						</label>
					</div>
				</fieldset>
			</div>
		</div>

		<footer
			class="bg-base-200 border-base-300 sticky bottom-0 z-5 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3"
		>
			{#if error}
				<p class="text-error mr-auto text-sm" role="alert">{error}</p>
			{/if}
			{#if busy && photos.length > 0}
				<progress class="progress progress-primary mr-auto w-40" value={progress} max="1"
				></progress>
			{/if}
			<a class="btn btn-ghost" href="/recipes">{cancel()}</a>
			<button class="btn btn-primary" disabled={busy || draft.name.trim() === ''}>
				{#if busy}<span class="loading loading-spinner loading-sm"></span>{/if}
				{save()}
			</button>
		</footer>
	</form>
</div>
