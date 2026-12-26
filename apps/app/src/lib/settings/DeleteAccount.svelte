<script lang="ts">
	import { onMount } from 'svelte';
	import type { components } from '$lib/api/api.gen';
	import { getApp, type AppState } from '$lib/app/state.svelte';
	import Dialog from '$lib/Dialog.svelte';
	import PersonPicker from '$lib/family/PersonPicker.svelte';
	import { i18n } from '$lib/i18n';
	import {
		cancel,
		delete_account,
		delete_account_removed,
		delete_account_stays,
		delete_confirm_word,
		delete_orphan_removed,
		delete_orphans,
		delete_orphans_no_handover,
		delete_removed_comments,
		delete_removed_own,
		delete_removed_profile,
		delete_splits_tree,
		delete_stays_backups,
		delete_stays_events,
		delete_stays_recipes,
		error_generic,
		hand_over,
		hand_over_to,
		handed_over,
		nobody_to_hand_over,
		type_to_confirm
	} from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import { personName } from '$lib/recipe/model';
	import { addAdmin, deleteAccount, getManagedProfiles } from './api';

	type Profile = components['schemas']['Admin'];

	let {
		onClose,
		managed
	}: {
		onClose: () => void;
		/**
		 * The managed profiles where they cannot be loaded from here, or null if that failed.
		 * Handing them over needs the family tree, so it is only offered inside the app.
		 */
		managed?: Profile[] | null;
	} = $props();

	const app: AppState | undefined = getApp();
	const candidates = $derived(
		app?.family.people.filter((person) => person.has_login && person.id !== app.userId) ?? []
	);
	const others = $derived(
		(app?.family.people ?? [])
			.filter((person) => !candidates.includes(person))
			.map((person) => person.id)
	);

	/** Profiles nobody else would manage. Undefined until known, and until then nothing is deleted. */
	let orphans: Profile[] | undefined = $state();
	let done: number[] = $state([]);
	let handing: number | undefined = $state();
	let chosen: number[] = $state([]);
	let typed = $state('');
	let busy = $state(false);
	let failed = $state(false);

	const confirmed = $derived(
		typed.trim().toLocaleUpperCase(languageTag()) === delete_confirm_word()
	);
	const isDeleted = (profile: Profile) => profile.label?.includes('DeletedPerson');

	const unmanaged = (profiles: Profile[]) =>
		profiles.filter((p) => !p.has_login && !p.has_other_admin);

	onMount(async () => {
		if (managed !== undefined) {
			failed = managed === null;
			if (managed !== null) orphans = unmanaged(managed);
			return;
		}
		const result = await getManagedProfiles();
		failed = !result.ok;
		if (result.ok) orphans = unmanaged(result.data.managed ?? []);
	});

	function choose(id: number) {
		handing = id;
		chosen = [];
	}

	async function handOver(id: number) {
		busy = true;
		const result = await addAdmin(id, chosen[0]);
		failed = !result.ok;
		if (result.ok) {
			done.push(id);
			handing = undefined;
		}
		busy = false;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!confirmed || busy || !orphans) return;
		busy = true;
		failed = false;
		const result = await deleteAccount();
		if (result.ok) {
			// A full load, so that nothing of the account stays in the page.
			window.location.assign(`${i18n.resolveRoute('/login', languageTag())}?deleted`);
			return;
		}
		failed = true;
		busy = false;
	}
</script>

<Dialog title={delete_account()} onClose={() => !busy && onClose()}>
	<div>
		<p class="font-semibold">{delete_account_removed()}</p>
		<ul class="list-disc pl-5">
			<li>{delete_removed_profile()}</li>
			<li>{delete_removed_comments()}</li>
			<li>{delete_removed_own()}</li>
		</ul>
	</div>
	<div>
		<p class="font-semibold">{delete_account_stays()}</p>
		<ul class="list-disc pl-5">
			<li>{delete_stays_events()}</li>
			<li>{delete_stays_recipes()}</li>
			<li>{delete_stays_backups()}</li>
		</ul>
	</div>
	<div class="alert alert-warning alert-soft">{delete_splits_tree()}</div>

	{#if orphans?.length}
		<div>
			<p class="font-semibold">{app ? delete_orphans() : delete_orphans_no_handover()}</p>
			<ul class="divide-base-300 divide-y">
				{#each orphans as profile (profile.id)}
					<li class="py-2">
						<div class="flex min-h-11 items-center justify-between gap-2">
							<span class="min-w-0 truncate">{personName(profile)}</span>
							{#if done.includes(profile.id!)}
								<span class="badge badge-success" role="status">{handed_over()}</span>
							{:else if app && !isDeleted(profile) && handing !== profile.id}
								<button
									type="button"
									class="btn btn-sm"
									aria-label="{hand_over()}: {personName(profile)}"
									onclick={() => choose(profile.id!)}
								>
									{hand_over()}
								</button>
							{/if}
						</div>
						{#if isDeleted(profile)}
							<p class="text-sm opacity-70">{delete_orphan_removed()}</p>
						{:else if handing === profile.id}
							{#if candidates.length === 0}
								<p class="text-sm">{nobody_to_hand_over()}</p>
							{:else}
								<fieldset>
									<legend class="pb-1 text-sm">{hand_over_to({ name: personName(profile) })}</legend
									>
									<!-- One person is enough, so the latest pick replaces the earlier one. -->
									<PersonPicker
										selected={chosen}
										exclude={others}
										onChange={(picked) => (chosen = picked.slice(-1))}
									/>
								</fieldset>
								<button
									type="button"
									class="btn btn-primary btn-sm mt-2"
									disabled={busy || chosen.length === 0}
									onclick={() => handOver(profile.id!)}
								>
									{hand_over()}
								</button>
							{/if}
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	{/if}

	<form id="delete-account" onsubmit={submit}>
		<label class="flex flex-col gap-1">
			<span class="font-semibold">{type_to_confirm({ thing: delete_confirm_word() })}</span>
			<input
				class="input w-full"
				bind:value={typed}
				autocomplete="off"
				autocapitalize="characters"
				spellcheck="false"
			/>
		</label>
	</form>
	{#if failed}
		<div class="alert alert-error alert-soft" role="alert">{error_generic()}</div>
	{/if}

	{#snippet actions()}
		<button type="button" class="btn" disabled={busy} onclick={onClose}>{cancel()}</button>
		<button class="btn btn-error" form="delete-account" disabled={!confirmed || busy || !orphans}>
			{delete_account()}
		</button>
	{/snippet}
</Dialog>
