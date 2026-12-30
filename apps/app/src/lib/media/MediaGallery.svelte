<script lang="ts">
	import {
		audio,
		video,
		photos as photosLabel,
		remove,
		upload as uploadLabel
	} from '$lib/paraglide/messages';
	import { MAX_IMAGE_SIZE_LABEL, MAX_UPLOAD_SIZE_LABEL } from './mediaLimits';
	import type { UploadFn } from './uploadMedia';
	import UploadMediaModal from './UploadMediaModal.svelte';
	import type { MediaField, MediaItem } from './types';

	export let photos: MediaItem[] | null | undefined = [];
	export let videos: MediaItem[] | null | undefined = [];
	export let audios: MediaItem[] | null | undefined = [];
	export let editorMode = false;
	/** Only handle photos: hides the video and audio lists and upload buttons. */
	export let photosOnly = false;
	/** The limit shown when uploading. */
	export let maxSizeLabel = photosOnly ? MAX_IMAGE_SIZE_LABEL : MAX_UPLOAD_SIZE_LABEL;
	/** Called with the field name and its full new item list after an add or remove. */
	export let onChange: (field: MediaField, items: MediaItem[]) => void = () => {};
	export let onRemoveMedia: (url: string) => void = () => {};
	/** Uploads a file for the owning entity and resolves with its media url. Hides uploading when unset. */
	export let upload: UploadFn | undefined = undefined;
	let uploadModal = false;
	let mediaType: 'audio' | 'video' | 'photo' = 'photo';

	$: lists = { photos, videos, audios };
	$: videoList = photosOnly ? [] : (videos ?? []);
	$: audioList = photosOnly ? [] : (audios ?? []);

	function removeItem(field: MediaField, index: number) {
		const items = lists[field] ?? [];
		const removed = items[index];
		onChange(
			field,
			items.filter((_, i) => i !== index)
		);
		if (removed?.url) onRemoveMedia(removed.url);
	}

	function addItem(newMedia: MediaItem) {
		const field: MediaField =
			mediaType === 'photo' ? 'photos' : mediaType === 'video' ? 'videos' : 'audios';
		onChange(field, [...(lists[field] ?? []), newMedia]);
	}
</script>

{#if photos?.length || (!photosOnly && (videos?.length || audios?.length))}
	<div class="divider">
		{photosOnly ? photosLabel() : `${photosLabel()}, ${video()} & ${audio()}`}
	</div>
	<div class="grid grid-cols-2 gap-4 md:grid-cols-4">
		{#each photos ?? [] as picture, index}
			<div class="relative">
				<img
					src={picture.url}
					alt={picture.description ?? photosLabel()}
					class="h-32 w-full rounded-lg object-cover shadow-md"
				/>
				{#if editorMode}
					<button
						class="btn btn-circle btn-error btn-xs absolute top-1 right-1"
						aria-label={remove()}
						on:click={() => removeItem('photos', index)}>✕</button
					>
				{/if}
			</div>
		{/each}
		{#each videoList as clip, index}
			<div class="relative">
				<video src={clip.url} controls class="h-32 w-full rounded-lg shadow-md">
					<track kind="captions" />
				</video>
				{#if editorMode}
					<button
						class="btn btn-circle btn-error btn-xs absolute top-1 right-1"
						aria-label={remove()}
						on:click={() => removeItem('videos', index)}>✕</button
					>
				{/if}
			</div>
		{/each}
		{#each audioList as recording, index}
			<div class="relative">
				<audio src={recording.url} controls class="w-full">
					<track kind="captions" />
				</audio>
				{#if editorMode}
					<button
						class="btn btn-circle btn-error btn-xs absolute top-1 right-1"
						aria-label={remove()}
						on:click={() => removeItem('audios', index)}>✕</button
					>
				{/if}
			</div>
		{/each}
	</div>
{/if}

{#if editorMode}
	<div class="divider">{uploadLabel()}</div>
	<div class="grid gap-4" class:grid-cols-3={!photosOnly} class:grid-cols-1={photosOnly}>
		<button
			class="btn btn-soft btn-xs"
			on:click={() => {
				uploadModal = true;
				mediaType = 'photo';
			}}
		>
			{'+ ' + photosLabel()}
		</button>
		{#if !photosOnly}
			<button
				class="btn btn-soft btn-xs"
				on:click={() => {
					uploadModal = true;
					mediaType = 'video';
				}}
			>
				{'+ ' + video()}
			</button>
			<button
				class="btn btn-soft btn-xs"
				on:click={() => {
					uploadModal = true;
					mediaType = 'audio';
				}}
			>
				{'+ ' + audio()}
			</button>
		{/if}
	</div>
{/if}

{#if uploadModal && upload}
	<UploadMediaModal
		closeModal={() => {
			uploadModal = false;
		}}
		{mediaType}
		{upload}
		{maxSizeLabel}
		onCreation={addItem}
	/>
{/if}
