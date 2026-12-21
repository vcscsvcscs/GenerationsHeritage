<script lang="ts">
	import { fade } from 'svelte/transition';

	import ModalButtons from './ModalButtons.svelte';
	import ProfileHeader from './ProfileHeader.svelte';
	import MediaGallery from '$lib/media/MediaGallery.svelte';
	import LifeEventsTimeline from './LifeEventsTimeline.svelte';
	import OtherDetails from './OtherDetails.svelte';
	import type { components } from '$lib/api/api.gen.js';
	import { createMediaSession } from '$lib/media/mediaSession';
	import { personMediaUrls, uploadMedia } from '$lib/media/uploadMedia';
	import { savePerson } from './savePerson';

	let {
		closeModal = () => {},
		person = {}
	}: {
		closeModal: () => void;
		person: components['schemas']['PersonProperties'] & {
			id?: string;
		};
	} = $props();

	let editorMode = $state(false);
	let draftPerson = $state({} as components['schemas']['PersonProperties']);
	const mediaSession = createMediaSession(() =>
		person.id === undefined ? undefined : { type: 'person', id: person.id }
	);

	async function uploadFile(
		file: File,
		kind?: 'profile_picture',
		onProgress?: (fraction: number) => void,
		signal?: AbortSignal
	) {
		const url = await uploadMedia(
			{ type: 'person', id: person.id! },
			file,
			kind,
			onProgress,
			signal
		);
		mediaSession.trackUpload(url);
		return url;
	}

	function handleGalleryChange(
		field: 'photos' | 'videos' | 'audios',
		items: components['schemas']['PersonProperties'][typeof field]
	) {
		person = { ...person, [field]: items };
		handleDraftPersonChange(field, items);
	}

	editorMode = false;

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

	function close() {
		// Closing without saving: uploads that were never saved would stay in R2 forever.
		void mediaSession.discard();
		closeModal();
		editorMode = false;
		draftPerson = {};
	}

	function toggleEdit() {
		editorMode = !editorMode;
	}

	async function save() {
		try {
			console.debug('Saving person data:', draftPerson);
			const failure = await savePerson(person.id, draftPerson);
			if (failure) {
				console.error(failure);
				alert(failure);
				return;
			}

			person = { ...person, ...draftPerson };
			await mediaSession.commit(personMediaUrls(person));
		} catch (error) {
			alert('An unexpected error occurred: ' + error);
		}
		editorMode = !editorMode;
	}
</script>

<div class="modal modal-open" transition:fade>
	<div class="modal-box max-h-80 max-h-screen w-full max-w-5xl overflow-y-auto">
		<div class="bg-base-100 sticky top-0 z-7">
			<ModalButtons {editorMode} onClose={close} onSave={save} onToggleEdit={toggleEdit} />
			<div class="divider"></div>
		</div>
		<ProfileHeader
			{person}
			{editorMode}
			onChange={handleDraftPersonChange}
			onRemoveMedia={mediaSession.markRemoved}
			uploadPicture={person.id === undefined
				? () => Promise.reject(new Error('missing person id'))
				: (file, onProgress, signal) => uploadFile(file, 'profile_picture', onProgress, signal)}
		/>
		<MediaGallery
			photos={person.photos}
			videos={person.videos}
			audios={person.audios}
			{editorMode}
			onChange={handleGalleryChange}
			onRemoveMedia={mediaSession.markRemoved}
			upload={person.id === undefined
				? undefined
				: (file, onProgress, signal) => uploadFile(file, undefined, onProgress, signal)}
		/>
		<LifeEventsTimeline
			person_life_events={person.life_events}
			{editorMode}
			onChange={handleDraftPersonChange}
		/>
		<OtherDetails {person} {editorMode} onChange={handleDraftPersonChange} />
	</div>
</div>
