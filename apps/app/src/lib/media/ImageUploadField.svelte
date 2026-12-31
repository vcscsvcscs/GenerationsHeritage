<script lang="ts">
	import {
		change_profile_picture,
		loading,
		unsupported_file_type,
		upload_failed
	} from '$lib/paraglide/messages';
	import { mdiAccount } from '@mdi/js';
	import Icon from '$lib/Icon.svelte';
	import { ACCEPT_IMAGE } from './mediaTypes';
	import type { UploadFn } from './uploadMedia';

	let {
		value = null,
		editorMode = false,
		alt = '',
		buttonLabel = change_profile_picture(),
		upload,
		onChange,
		onRemoveMedia = () => {}
	}: {
		/** Current image url. */
		value?: string | null;
		editorMode?: boolean;
		alt?: string;
		buttonLabel?: string;
		/** Uploads the picked image and resolves with its stored media url. */
		upload: UploadFn;
		/** Called with the new url after a successful upload. */
		onChange: (url: string) => void;
		/** Called with the replaced url so the owner can delete it after saving. */
		onRemoveMedia?: (url: string) => void;
	} = $props();

	let input = $state<HTMLInputElement>();
	let preview = $state<string | undefined>();
	let uploading = $state(false);
	let error = $state('');

	async function change(e: Event) {
		const target = e.target as HTMLInputElement;
		const picture = target.files?.[0];
		target.value = '';
		if (!picture) return;
		if (!picture.type.startsWith('image/')) {
			error = unsupported_file_type();
			return;
		}

		error = '';
		uploading = true;
		const objectUrl = URL.createObjectURL(picture);
		preview = objectUrl;
		try {
			const url = await upload(picture);
			if (value) onRemoveMedia(value);
			onChange(url);
		} catch (e) {
			error = e instanceof Error ? e.message : upload_failed();
		} finally {
			URL.revokeObjectURL(objectUrl);
			preview = undefined;
			uploading = false;
		}
	}
</script>

{#if preview || value}
	<img
		src={preview || value}
		{alt}
		class="rounded-box h-48 w-48 object-cover"
		class:opacity-50={uploading}
	/>
{:else}
	<div
		class="bg-base-200 text-base-content/30 rounded-box flex h-48 w-48 items-center justify-center"
	>
		<Icon path={mdiAccount} class="h-28 w-28" />
	</div>
{/if}
{#if editorMode}
	<input bind:this={input} type="file" accept={ACCEPT_IMAGE} class="hidden" onchange={change} />
	<button class="btn btn-sm" disabled={uploading} onclick={() => input?.click()}>
		{#if uploading}
			<span class="loading loading-spinner loading-xs"></span>
			{loading()}
		{:else}
			{buttonLabel}
		{/if}
	</button>
	{#if error}
		<p role="alert" class="text-error text-xs">{error}</p>
	{/if}
{/if}
