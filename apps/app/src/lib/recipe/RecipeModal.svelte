<script lang="ts">
	import { fade } from 'svelte/transition';
	import {
		add_ingredient,
		add_step,
		category,
		confirm_delete_recipe,
		could_make_it,
		description,
		favourite,
		first_recorded,
		ingredients,
		instructions,
		like_it,
		loading,
		name,
		notes,
		origin,
		others_said,
		recipe_action_failed,
		recipe_load_failed,
		recipe_name_required
	} from '$lib/paraglide/messages';
	import MediaGallery from '$lib/media/MediaGallery.svelte';
	import { createMediaSession } from '$lib/media/mediaSession';
	import { uploadMedia } from '$lib/media/uploadMedia';
	import RecipeModalButtons from './RecipeModalButtons.svelte';
	import StringListEditor from './StringListEditor.svelte';
	import {
		cleanList,
		deleteRecipe,
		fetchRecipe,
		recipeMediaUrls,
		removeLikes,
		saveRecipe,
		setLikes,
		type LikesProps,
		type RecipeProps
	} from './recipes';

	let {
		recipeId,
		personId,
		likes = null,
		startInEditor = false,
		closeModal = () => {},
		onChanged = () => {}
	}: {
		recipeId: number;
		/** The person whose like/favourite flags are shown and toggled. */
		personId: number;
		likes?: LikesProps | null;
		startInEditor?: boolean;
		closeModal?: () => void;
		/** Called after anything persisted (save, like toggle, delete) so lists can refresh. */
		onChanged?: () => void;
	} = $props();

	let recipe: RecipeProps | null = $state(null);
	let loadFailed = $state(false);
	let canManage = $state(false);
	let editorMode = $state(false);
	let draft: RecipeProps = $state({});
	let currentLikes: LikesProps | null = $state(null);

	const mediaSession = createMediaSession(() => ({ type: 'recipe', id: recipeId }));

	$effect(() => {
		currentLikes = likes;
		void load();
	});

	async function load() {
		const [props, manage] = await Promise.all([
			fetchRecipe(recipeId),
			fetch(`/api/recipe/${recipeId}/manage`)
				.then((r) => r.ok)
				.catch(() => false)
		]);
		canManage = manage;
		if (props === null) {
			loadFailed = true;
			return;
		}
		recipe = props;
		if (startInEditor && manage) editorMode = true;
	}

	function change<K extends keyof RecipeProps>(field: K, value: RecipeProps[K]) {
		draft[field] = value;
		recipe = { ...recipe, [field]: value };
	}

	function changeText(field: 'name' | 'origin' | 'category' | 'description' | 'notes', v: string) {
		change(field, v);
	}

	function changeDate(value: string) {
		change('first_recorded', value === '' ? null : value);
	}

	async function uploadPhoto(file: File) {
		const url = await uploadMedia({ type: 'recipe', id: recipeId }, file);
		mediaSession.trackUpload(url);
		return url;
	}

	function close() {
		// Uploads that were never saved would stay in R2 forever.
		void mediaSession.discard();
		closeModal();
	}

	async function save() {
		if (recipe === null) return;
		if (draft.name !== undefined && (draft.name ?? '').trim() === '') {
			alert(recipe_name_required());
			return;
		}
		const body: RecipeProps = { ...draft };
		if (body.ingredients) body.ingredients = cleanList(body.ingredients);
		if (body.instructions) body.instructions = cleanList(body.instructions);
		try {
			if (Object.keys(body).length > 0) {
				const failure = await saveRecipe(recipeId, body);
				if (failure) {
					console.error(failure);
					alert(failure);
					return;
				}
				recipe = { ...recipe, ...body };
				onChanged();
			}
			await mediaSession.commit(recipeMediaUrls(recipe));
			draft = {};
			editorMode = false;
		} catch (error) {
			alert('An unexpected error occurred: ' + error);
		}
	}

	async function remove() {
		if (!confirm(confirm_delete_recipe())) return;
		if (!(await deleteRecipe(recipeId))) {
			alert(recipe_action_failed());
			return;
		}
		void mediaSession.discard();
		onChanged();
		closeModal();
	}

	async function toggleLike(flag: 'favourite' | 'like_it' | 'could_make_it') {
		const next: LikesProps = { ...currentLikes, [flag]: !currentLikes?.[flag] };
		const anySet = next.favourite || next.like_it || next.could_make_it;
		const ok = anySet
			? await setLikes(recipeId, personId, next)
			: await removeLikes(recipeId, personId);
		if (!ok) {
			alert(recipe_action_failed());
			return;
		}
		currentLikes = anySet ? next : null;
		onChanged();
	}

	const flags = [
		{ key: 'favourite', label: favourite },
		{ key: 'like_it', label: like_it },
		{ key: 'could_make_it', label: could_make_it }
	] as const;
</script>

<div class="modal modal-open z-20" transition:fade>
	<div class="modal-box max-h-screen w-full max-w-5xl overflow-y-auto">
		<div class="bg-base-100 sticky top-0 z-7">
			<RecipeModalButtons
				{editorMode}
				{canManage}
				onClose={close}
				onToggleEdit={() => (editorMode = !editorMode)}
				onSave={save}
				onDelete={remove}
			/>
			<div class="divider"></div>
		</div>

		{#if loadFailed}
			<p class="text-error">{recipe_load_failed()}</p>
		{:else if recipe === null}
			<p>{loading()}</p>
		{:else}
			{#if editorMode}
				<label class="form-control mb-2 w-full">
					<span class="label-text font-bold">{name()}</span>
					<input
						type="text"
						class="input input-bordered w-full"
						value={recipe.name ?? ''}
						oninput={(e) => changeText('name', e.currentTarget.value)}
					/>
				</label>
			{:else}
				<h2 class="mb-2 text-2xl font-bold">{recipe.name}</h2>
			{/if}

			<div class="mb-4 flex flex-wrap gap-2">
				{#each flags as flag}
					<button
						class="btn btn-sm {currentLikes?.[flag.key] ? 'btn-primary' : 'btn-outline'}"
						onclick={() => toggleLike(flag.key)}
					>
						{flag.label()}
					</button>
				{/each}
			</div>

			<div class="grid grid-cols-1 gap-4 md:grid-cols-3">
				{#each [{ key: 'origin', label: origin }, { key: 'category', label: category }] as const as field}
					<div>
						<span class="label-text font-bold">{field.label()}</span>
						{#if editorMode}
							<input
								type="text"
								class="input input-bordered input-sm w-full"
								value={recipe[field.key] ?? ''}
								oninput={(e) => changeText(field.key, e.currentTarget.value)}
							/>
						{:else}
							<p class="text-sm text-gray-700">{recipe[field.key] || '-'}</p>
						{/if}
					</div>
				{/each}
				<div>
					<span class="label-text font-bold">{first_recorded()}</span>
					{#if editorMode}
						<input
							type="date"
							class="input input-bordered input-sm w-full"
							value={recipe.first_recorded ?? ''}
							oninput={(e) => changeDate(e.currentTarget.value)}
						/>
					{:else}
						<p class="text-sm text-gray-700">{recipe.first_recorded || '-'}</p>
					{/if}
				</div>
			</div>

			<div class="mt-4">
				<span class="label-text font-bold">{description()}</span>
				{#if editorMode}
					<textarea
						class="textarea textarea-bordered textarea-sm w-full"
						value={recipe.description ?? ''}
						oninput={(e) => changeText('description', e.currentTarget.value)}
					></textarea>
				{:else}
					<p class="text-sm whitespace-pre-line text-gray-700">{recipe.description || '-'}</p>
				{/if}
			</div>

			<MediaGallery
				photos={recipe.photos}
				photosOnly
				{editorMode}
				onChange={(_, items) => change('photos', items)}
				onRemoveMedia={mediaSession.markRemoved}
				upload={canManage ? uploadPhoto : undefined}
			/>

			<div class="mt-4">
				<span class="label-text font-bold">{ingredients()}</span>
				<StringListEditor
					items={recipe.ingredients ?? []}
					{editorMode}
					addLabel={add_ingredient()}
					onChange={(items) => change('ingredients', items)}
				/>
			</div>
			<div class="mt-4">
				<span class="label-text font-bold">{instructions()}</span>
				<StringListEditor
					items={recipe.instructions ?? []}
					{editorMode}
					ordered
					addLabel={add_step()}
					onChange={(items) => change('instructions', items)}
				/>
			</div>

			<div class="mt-4">
				<span class="label-text font-bold">{notes()}</span>
				{#if editorMode}
					<textarea
						class="textarea textarea-bordered textarea-sm w-full"
						value={recipe.notes ?? ''}
						oninput={(e) => changeText('notes', e.currentTarget.value)}
					></textarea>
				{:else}
					<p class="text-sm whitespace-pre-line text-gray-700">{recipe.notes || '-'}</p>
				{/if}
			</div>

			{#if recipe.others_said?.length}
				<div class="divider">{others_said()}</div>
				<div class="flex flex-col gap-2">
					{#each recipe.others_said as said}
						<div class="card bg-base-200 p-3 text-sm">
							<span class="font-bold">{said.name}</span>
							<span>{said.said}</span>
						</div>
					{/each}
				</div>
			{/if}
		{/if}
	</div>
</div>
