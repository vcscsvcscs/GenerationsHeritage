<script lang="ts">
	import { onDestroy } from 'svelte';
	import {
		audio,
		cancel,
		date,
		description,
		file,
		loading,
		max_file_size,
		media_title,
		missing_field,
		photos,
		unsupported_file_type,
		upload as uploadLabel,
		upload_failed,
		video
	} from '$lib/paraglide/messages';
	import { MAX_UPLOAD_SIZE_LABEL } from './mediaLimits';
	import { ACCEPT_AUDIO, ACCEPT_IMAGE, ACCEPT_VIDEO } from './mediaTypes';
	import { UploadCancelledError, type UploadFn } from './uploadMedia';

	export let closeModal: () => void;
	export let onCreation: (newMedia: {
		url: string;
		name: string;
		description: string;
		date?: string;
	}) => void = () => {};
	export let mediaType: 'audio' | 'video' | 'photo' = 'photo';
	/** Uploads the selected file and resolves with its stored media url. */
	export let upload: UploadFn;
	/** Shown under the file input, e.g. the limit that applies to this upload. */
	export let maxSizeLabel: string = MAX_UPLOAD_SIZE_LABEL;

	let selectedFile: File | null = null;
	let uploading = false;
	let error = '';
	let progress = 0;
	let controller: AbortController | null = null;
	onDestroy(() => controller?.abort());

	let newMedia = {
		name: '',
		description: '',
		date: ''
	};

	$: acceptTypes =
		mediaType === 'audio' ? ACCEPT_AUDIO : mediaType === 'video' ? ACCEPT_VIDEO : ACCEPT_IMAGE;
	$: mediaLabel = mediaType === 'audio' ? audio() : mediaType === 'video' ? video() : photos();

	function handleFileChange(e: Event) {
		const input = e.target as HTMLInputElement;
		selectedFile = input.files?.[0] ?? null;
	}

	async function submit() {
		const name = newMedia.name.trim();
		if (!selectedFile) {
			error = missing_field({ field: file() });
			return;
		}
		if (!name) {
			error = missing_field({ field: media_title() });
			return;
		}

		if (!selectedFile.type.startsWith(`${mediaType === 'photo' ? 'image' : mediaType}/`)) {
			error = unsupported_file_type();
			return;
		}

		uploading = true;
		progress = 0;
		error = '';
		const current = new AbortController();
		controller = current;
		try {
			const url = await upload(selectedFile, (f) => (progress = f), current.signal);
			if (current.signal.aborted) return;
			onCreation({
				url,
				name,
				description: newMedia.description,
				...(newMedia.date && { date: newMedia.date })
			});
			closeModal();
		} catch (e) {
			if (e instanceof UploadCancelledError) return;
			error = e instanceof Error ? e.message : upload_failed();
		} finally {
			uploading = false;
			controller = null;
		}
	}

	function cancelUpload() {
		controller?.abort();
		closeModal();
	}
</script>

<div class="modal modal-open z-8">
	<div class="modal-box w-full max-w-xl">
		<h3 class="text-lg font-bold">{uploadLabel()} {mediaLabel}</h3>

		<div class="form-control mt-4">
			<label for="mfile" class="label">{file()}</label>
			<input
				id="mfile"
				type="file"
				accept={acceptTypes}
				class="file-input file-input-bordered w-full"
				disabled={uploading}
				on:change={handleFileChange}
			/>
			<span class="label text-xs">{max_file_size({ size: maxSizeLabel })}</span>
		</div>

		<div class="form-control mt-4">
			<label for="mtitle" class="label">{media_title()}</label>
			<input
				id="mtitle"
				bind:value={newMedia.name}
				class="input input-bordered w-full"
				disabled={uploading}
			/>
		</div>

		<div class="form-control mt-4">
			<label for="mdesc" class="label">{description()}</label>
			<textarea
				id="mdesc"
				bind:value={newMedia.description}
				class="textarea textarea-bordered w-full"
				disabled={uploading}
			>
			</textarea>
		</div>

		<div class="form-control mt-4">
			<label for="mdate" class="label">{date()}</label>
			<input
				id="mdate"
				type="date"
				bind:value={newMedia.date}
				class="input input-bordered w-full"
				disabled={uploading}
			/>
		</div>

		{#if uploading}
			<progress class="progress progress-primary mt-4 w-full" value={progress} max="1"></progress>
		{/if}

		{#if error}
			<div role="alert" class="alert alert-error mt-4">{error}</div>
		{/if}

		<div class="modal-action">
			<button class="btn btn-outline" on:click={cancelUpload}>{cancel()}</button>
			<button class="btn btn-primary" disabled={uploading} on:click={submit}>
				{#if uploading}
					<span class="loading loading-spinner loading-xs"></span>
					{loading()}
				{:else}
					{uploadLabel()}
				{/if}
			</button>
		</div>
	</div>
</div>
