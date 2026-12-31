<script lang="ts">
	import AdminMenu from '$lib/admin/Modal.svelte';
	import { getApp } from '$lib/app/state.svelte';
	import HealthSettings from '$lib/health/HealthSettings.svelte';
	import {
		account,
		danger_zone,
		delete_account,
		download_data,
		download_data_note,
		error_generic,
		language,
		log_out_everywhere,
		log_out_everywhere_apps,
		log_out_everywhere_note,
		logout,
		managed_profiles,
		own_profile,
		privacy_policy,
		settings,
		storage,
		storage_free,
		storage_note,
		storage_unavailable,
		storage_used,
		theme,
		title
	} from '$lib/paraglide/messages';
	import { availableLanguageTags, languageTag } from '$lib/paraglide/runtime';
	import type { AvailableLanguageTag } from '$lib/paraglide/runtime';
	import { errorMessage } from '$lib/recipe/errors';
	import Admins from '$lib/settings/Admins.svelte';
	import { saveSettings } from '$lib/settings/api';
	import ConnectedApps from '$lib/settings/ConnectedApps.svelte';
	import DeleteAccount from '$lib/settings/DeleteAccount.svelte';
	import { switchToLanguage } from '$lib/switchToLanguage';
	import ThemeSelect from '$lib/ThemeSelect.svelte';

	let { data, form } = $props();

	const app = getApp();
	const languageNames: Record<AvailableLanguageTag, string> = { hu: 'Magyar', en: 'English' };
	let failed = $state(false);
	let showManaged = $state(false);
	let deleting = $state(false);

	const megabytes = (bytes: number) =>
		`${(bytes / 1024 / 1024).toLocaleString(languageTag(), { maximumFractionDigits: 1 })} MB`;

	async function save(changes: Parameters<typeof saveSettings>[0]): Promise<boolean> {
		const result = await saveSettings(changes);
		failed = !result.ok;
		return result.ok;
	}

	async function changeLanguage(event: Event) {
		const select = event.currentTarget as HTMLSelectElement;
		const next = select.value as AvailableLanguageTag;
		if (await save({ language: next })) switchToLanguage(next);
		else select.value = languageTag();
	}

	async function openProfile(id: number) {
		const failure = await app.openProfile(id);
		if (failure !== null) alert(errorMessage(failure));
	}
</script>

<svelte:head>
	<title>{title({ page: settings() })}</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto flex max-w-xl flex-col gap-4 p-4 pb-32 lg:pt-8">
		<h1 class="text-2xl font-bold">{settings()}</h1>

		{#if failed || form?.message}
			<div class="alert alert-error alert-soft" role="alert">
				{form?.message ?? error_generic()}
			</div>
		{/if}

		<section class="card card-border border-base-300 bg-base-100">
			<div class="card-body gap-3 p-4">
				<label class="flex items-center justify-between gap-4">
					<span class="font-semibold">{language()}</span>
					<select class="select select-sm w-40" value={languageTag()} onchange={changeLanguage}>
						{#each availableLanguageTags as tag (tag)}
							<option value={tag} lang={tag}>{languageNames[tag]}</option>
						{/each}
					</select>
				</label>
				<div class="flex items-center justify-between gap-4">
					<span class="font-semibold">{theme()}</span>
					<ThemeSelect onChange={(name) => void save({ theme: name })} />
				</div>
			</div>
		</section>

		<section class="card card-border border-base-300 bg-base-100">
			<div class="card-body gap-3 p-4">
				<h2 class="card-title text-base">{account()}</h2>
				<button type="button" class="btn" onclick={() => openProfile(app.userId)}>
					{own_profile()}
				</button>
				<a class="link" href="/privacy">{privacy_policy()}</a>
				<!-- A file, not a page: neither the router nor a language prefix applies. -->
				<a class="btn" href="/api/account/export" download data-sveltekit-reload>
					{download_data()}
				</a>
				<p class="text-sm opacity-70">{download_data_note()}</p>
			</div>
		</section>

		<section class="card card-border border-base-300 bg-base-100">
			<div class="card-body gap-3 p-4">
				<Admins />
				<button type="button" class="btn" onclick={() => (showManaged = true)}>
					{managed_profiles()}
				</button>
			</div>
		</section>

		<HealthSettings />

		{#if data.connections}
			<ConnectedApps {...data.connections} />
		{/if}

		<section class="card card-border border-base-300 bg-base-100">
			<div class="card-body gap-2 p-4">
				<h2 class="card-title text-base">{storage()}</h2>
				{#if data.storage === null}
					<p>{storage_unavailable()}</p>
				{:else}
					{@const { used, limit } = data.storage}
					{#if limit !== null}
						<progress
							class="progress progress-primary"
							value={Math.min(used, limit)}
							max={limit}
							aria-label={storage()}
						></progress>
						<p>{storage_used({ used: megabytes(used), limit: megabytes(limit) })}</p>
						<p>{storage_free({ size: megabytes(Math.max(limit - used, 0)) })}</p>
					{:else}
						<p>{megabytes(used)}</p>
					{/if}
				{/if}
				<p class="text-sm opacity-70">{storage_note()}</p>
			</div>
		</section>

		<section class="card card-border border-base-300 bg-base-100">
			<div class="card-body gap-3 p-4">
				<!-- Preloading would log out already on hover. -->
				<a class="btn" href="/logout" data-sveltekit-preload-data="off" data-sveltekit-reload>
					{logout()}
				</a>
				<form method="POST" action="?/logoutEverywhere">
					<button class="btn btn-outline btn-error w-full">{log_out_everywhere()}</button>
				</form>
				<p class="text-sm opacity-70">
					{log_out_everywhere_note()}
					{#if data.connections}{log_out_everywhere_apps()}{/if}
				</p>
			</div>
		</section>

		<section class="card bg-base-100 border-error border shadow-sm">
			<div class="card-body gap-3 p-4">
				<h2 class="card-title text-base">{danger_zone()}</h2>
				<button type="button" class="btn btn-outline btn-error" onclick={() => (deleting = true)}>
					{delete_account()}
				</button>
			</div>
		</section>
	</div>
</div>

{#if showManaged}
	<AdminMenu
		closeModal={() => (showManaged = false)}
		editProfile={(id: number) => void openProfile(id)}
		removePersonFromGraph={(id: number) => app.family.remove(id)}
	/>
{/if}
{#if deleting}
	<DeleteAccount onClose={() => (deleting = false)} />
{/if}
