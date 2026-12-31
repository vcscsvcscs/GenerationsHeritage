<script lang="ts">
	import { onDestroy } from 'svelte';
	import { mdiPencil } from '@mdi/js';

	import Dialog from '$lib/Dialog.svelte';
	import Icon from '$lib/Icon.svelte';
	import { personName } from '$lib/recipe/model';
	import ProfileHeader from './ProfileHeader.svelte';
	import MediaGallery from '$lib/media/MediaGallery.svelte';
	import LifeEventsTimeline from './LifeEventsTimeline.svelte';
	import OtherDetails from './OtherDetails.svelte';
	import HealthSection from '$lib/health/HealthSection.svelte';
	import type { components } from '$lib/api/api.gen.js';
	import { createMediaSession } from '$lib/media/mediaSession';
	import { personMediaUrls, uploadMedia } from '$lib/media/uploadMedia';
	import Comments from '$lib/comments/Comments.svelte';
	import { profileComments } from '$lib/comments/api';
	import {
		cancel,
		close as closeLabel,
		edit,
		save as saveLabel,
		profile_comments,
		profile_incomplete,
		restricted_profile,
		unsaved_changes
	} from '$lib/paraglide/messages';
	import { cleanDraft } from './fields';
	import { savePerson } from './savePerson';

	let {
		closeModal = () => {},
		onSaved = () => {},
		loaded = true,
		restricted = false,
		person = {}
	}: {
		closeModal: () => void;
		/** Called with the stored person after a successful save. */
		onSaved?: (person: components['schemas']['PersonProperties'] & { id?: string }) => void;
		/** Whether `person` is complete. Saving an incomplete profile would overwrite what is missing. */
		loaded?: boolean | 'failed';
		/** Only the base profile came, as the viewer is not close family. */
		restricted?: boolean;
		person: components['schemas']['PersonProperties'] & {
			id?: string;
		};
	} = $props();

	let editorMode = $state(false);
	let draftPerson = $state({} as components['schemas']['PersonProperties']);
	/** What the editor shows: the stored person plus unsaved edits. Edits never touch `person`. */
	const view = $derived({ ...person, ...draftPerson });
	let uploads = $state(0);
	let saving = $state(false);
	const working = $derived(saving || uploads > 0);
	const mediaSession = createMediaSession(() =>
		person.id === undefined ? undefined : { type: 'person', id: person.id }
	);
	// Safety net when the parent unmounts the modal: stop uploads and delete unsaved ones.
	onDestroy(() => void mediaSession.dispose());

	async function uploadFile(
		file: File,
		kind?: 'profile_picture',
		onProgress?: (fraction: number) => void,
		signal?: AbortSignal
	) {
		uploads += 1;
		try {
			// Aborted when the editor is closed, so an upload cannot outlive a discard.
			const url = await uploadMedia(
				{ type: 'person', id: person.id! },
				file,
				kind,
				onProgress,
				signal ? AbortSignal.any([signal, mediaSession.signal]) : mediaSession.signal
			);
			// After dispose this deletes the late upload instead of tracking it.
			mediaSession.trackUpload(url);
			return url;
		} finally {
			uploads -= 1;
		}
	}

	function handleGalleryChange(
		field: 'photos' | 'videos' | 'audios',
		items: components['schemas']['PersonProperties'][typeof field]
	) {
		handleDraftPersonChange(field, items);
	}

	function handleDraftPersonChange<K extends keyof components['schemas']['PersonProperties']>(
		field: K,
		value: components['schemas']['PersonProperties'][K]
	) {
		draftPerson[field] = value;
		if (field === 'invite_code') {
			save().then(() => {
				editorMode = true;
			});
			return;
		}
	}

	const mayDiscard = () => Object.keys(draftPerson).length === 0 || confirm(unsaved_changes());

	function close() {
		if (working || !mayDiscard()) return;
		// Closing without saving: uploads that were never saved would stay in R2 forever.
		void mediaSession.dispose();
		closeModal();
		editorMode = false;
		draftPerson = {};
	}

	function toggleEdit() {
		if (working || loaded !== true || restricted) return;
		if (editorMode) {
			if (!mayDiscard()) return;
			// Back without saving: drop the draft and the uploads that belonged to it.
			void mediaSession.discard();
			draftPerson = {};
		}
		editorMode = !editorMode;
	}

	async function save() {
		if (working) return;
		saving = true;
		try {
			const draft = cleanDraft(draftPerson);
			const failure = await savePerson(person.id, draft);
			if (failure) {
				console.error(failure);
				alert(failure);
				return;
			}

			person = { ...person, ...draft };
			draftPerson = {};
			onSaved(person);
			await mediaSession.commit(personMediaUrls(person));
			editorMode = false;
		} catch (error) {
			alert('An unexpected error occurred: ' + error);
		} finally {
			saving = false;
		}
	}
</script>

<Dialog title={personName(view)} onClose={close} size="xl">
	<div>
		{#if loaded === 'failed'}
			<div class="alert alert-error alert-soft mb-4" role="alert">{profile_incomplete()}</div>
		{/if}
		{#if restricted}
			<div class="alert alert-info alert-soft mb-4" role="status">{restricted_profile()}</div>
		{/if}
		<ProfileHeader
			{restricted}
			person={view}
			{editorMode}
			onChange={handleDraftPersonChange}
			onRemoveMedia={mediaSession.markRemoved}
			uploadPicture={person.id === undefined
				? () => Promise.reject(new Error('missing person id'))
				: (file, onProgress, signal) => uploadFile(file, 'profile_picture', onProgress, signal)}
		/>
		<OtherDetails
			person={view}
			{editorMode}
			showEmpty={loaded === true && !restricted}
			onChange={handleDraftPersonChange}
		/>
		<MediaGallery
			photos={view.photos}
			videos={view.videos}
			audios={view.audios}
			{editorMode}
			onChange={handleGalleryChange}
			onRemoveMedia={mediaSession.markRemoved}
			upload={person.id === undefined
				? undefined
				: (file, onProgress, signal) => uploadFile(file, undefined, onProgress, signal)}
		/>
		{#if person.id !== undefined}
			<LifeEventsTimeline personId={Number(person.id)} />
		{/if}
		{#if person.id !== undefined && loaded === true && !restricted}
			<HealthSection personId={Number(person.id)} died={Boolean(view.died)} />
		{/if}
		{#if person.id !== undefined}
			<div class="divider"></div>
			<Comments source={profileComments(person.id)} title={profile_comments()} />
		{/if}
	</div>

	{#snippet actions()}
		{#if editorMode}
			<button class="btn btn-ghost" onclick={toggleEdit} disabled={working}>{cancel()}</button>
			<button class="btn btn-primary" onclick={save} disabled={working}>
				{#if saving}<span class="loading loading-spinner loading-sm"></span>{/if}
				{saveLabel()}
			</button>
		{:else}
			<button class="btn btn-ghost" onclick={close} disabled={working}>{closeLabel()}</button>
			<button
				class="btn btn-primary"
				onclick={toggleEdit}
				disabled={working || loaded !== true || restricted}
			>
				<Icon path={mdiPencil} />
				{edit()}
			</button>
		{/if}
	{/snippet}
</Dialog>
