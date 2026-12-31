<script lang="ts">
	import {
		hard_delete,
		managed_profiles,
		delete_profile,
		edit,
		close,
		create_person,
		id as idLabel,
		no_data
	} from '$lib/paraglide/messages';
	import { mdiAccountPlus } from '@mdi/js';
	import Dialog from '$lib/Dialog.svelte';
	import Icon from '$lib/Icon.svelte';
	import PersonAvatar from '$lib/recipe/PersonAvatar.svelte';
	import { personName } from '$lib/recipe/model';
	import type { components, operations } from '$lib/api/api.gen';

	let {
		closeModal,
		editProfile = () => {},
		removePersonFromGraph = () => {},
		createProfile
	} = $props<{
		closeModal: () => void;
		removePersonFromGraph?: (id: number) => void;
		editProfile?: (id: number) => void;
		createProfile?: () => void;
	}>();

	let managed_profiles_list: components['schemas']['Admin'][] = $state([]);
	async function fetchManagedProfiles() {
		try {
			const response = await fetch(`/api/managed_profiles`, {
				method: 'GET',
				headers: {
					'Content-Type': 'application/json'
				}
			});

			if (!response.ok || response.status !== 200) {
				console.log('Cannot get managed profiles, status: ' + response.status);
				return;
			}

			const data = await response.json();
			managed_profiles_list = [
				...((
					data as operations['getManagedProfiles']['responses']['200']['content']['application/json']
				).managed ?? [])
			];
		} catch (error) {
			console.error('Error fetching managed profiles:', error);
		}
	}

	fetchManagedProfiles();

	async function deleteProfile(id: number) {
		fetch('/api/person/' + id, {
			method: 'DELETE',
			headers: {
				'Content-Type': 'application/json'
			}
		})
			.then((response) => {
				if (response.ok) {
					removePersonFromGraph(id);
					managed_profiles_list.forEach((profile) => {
						if (profile.id === id) {
							profile.label = ['DeletedPerson'];
						}
					});
					return;
				} else {
					alert('Error deleting person');
				}
			})
			.catch((error) => {
				console.info('Error:', error);
			});
	}

	async function hardDeleteProfile(id: number) {
		fetch('/api/person/' + id + '/hard-delete', {
			method: 'DELETE',
			headers: {
				'Content-Type': 'application/json'
			}
		})
			.then((response) => {
				if (response.ok) {
					managed_profiles_list = managed_profiles_list.filter((profile) => profile.id !== id);
					return;
				} else {
					alert('Error deleting person');
				}
			})
			.catch((error) => {
				console.error('Error:', error);
			});
	}
</script>

<Dialog title={managed_profiles()} onClose={closeModal}>
	{#if managed_profiles_list.length === 0}
		<p class="text-base-content/70 py-6 text-center">{no_data()}</p>
	{/if}
	<ul class="divide-base-300 -my-2 flex flex-col divide-y">
		{#each managed_profiles_list as profile (profile.id)}
			{@const deleted = profile.label?.includes('DeletedPerson')}
			<li class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-2">
				<PersonAvatar person={profile} size="h-9 w-9 text-sm" />
				<div class="min-w-32 flex-1">
					<div class={['font-medium', deleted && 'line-through opacity-60']}>
						{personName(profile)}
					</div>
					<div class="text-base-content/70 text-xs">{idLabel()} {profile.id}</div>
				</div>
				<!-- Someone with a login decides alone about deleting their profile. -->
				{#if deleted && !profile.has_login}
					<button
						class="btn btn-ghost btn-sm text-error"
						onclick={() => hardDeleteProfile(profile.id!)}
					>
						{hard_delete()}
					</button>
				{:else if !deleted}
					<button class="btn btn-sm" onclick={() => editProfile(profile.id!)}>{edit()}</button>
					{#if !profile.has_login}
						<button
							class="btn btn-ghost btn-sm text-error"
							onclick={() => deleteProfile(profile.id!)}
						>
							{delete_profile()}
						</button>
					{/if}
				{/if}
			</li>
		{/each}
	</ul>

	{#snippet actions()}
		<button class="btn btn-ghost" onclick={closeModal}>{close()}</button>
		{#if createProfile}
			<button
				class="btn btn-primary"
				onclick={() => {
					createProfile();
					closeModal();
				}}
			>
				<Icon path={mdiAccountPlus} />
				{create_person()}
			</button>
		{/if}
	{/snippet}
</Dialog>
