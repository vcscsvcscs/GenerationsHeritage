<script lang="ts">
	import { getApp } from '$lib/app/state.svelte';
	import {
		account,
		error_generic,
		language,
		log_out_everywhere,
		log_out_everywhere_note,
		logout,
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
	import { saveSettings } from '$lib/settings/api';
	import { switchToLanguage } from '$lib/switchToLanguage';
	import ThemeSelect from '$lib/ThemeSelect.svelte';

	let { data } = $props();

	const app = getApp();
	const languageNames: Record<AvailableLanguageTag, string> = { hu: 'Magyar', en: 'English' };
	let failed = $state(false);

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

	async function openOwnProfile() {
		const failure = await app.openProfile(app.userId);
		if (failure !== null) alert(errorMessage(failure));
	}
</script>

<svelte:head>
	<title>{title({ page: settings() })}</title>
</svelte:head>

<div class="h-full overflow-y-auto">
	<div class="mx-auto flex max-w-xl flex-col gap-4 p-4 pb-32 xl:pt-20">
		<h1 class="text-2xl font-bold">{settings()}</h1>

		{#if failed}
			<div class="alert alert-error alert-soft" role="alert">{error_generic()}</div>
		{/if}

		<section class="card bg-base-100 shadow-sm">
			<div class="card-body gap-3 p-4">
				<label class="flex items-center justify-between gap-4">
					<span class="font-semibold">{language()}</span>
					<select class="select w-40" value={languageTag()} onchange={changeLanguage}>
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

		<section class="card bg-base-100 shadow-sm">
			<div class="card-body gap-3 p-4">
				<h2 class="card-title text-base">{account()}</h2>
				<button type="button" class="btn btn-primary" onclick={openOwnProfile}>
					{own_profile()}
				</button>
				<a class="link" href="/privacy">{privacy_policy()}</a>
			</div>
		</section>

		<section class="card bg-base-100 shadow-sm">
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

		<section class="card bg-base-100 shadow-sm">
			<div class="card-body gap-3 p-4">
				<!-- Preloading would log out already on hover. -->
				<a class="btn" href="/logout" data-sveltekit-preload-data="off" data-sveltekit-reload>
					{logout()}
				</a>
				<form method="POST" action="?/logoutEverywhere">
					<button class="btn btn-error btn-outline w-full">{log_out_everywhere()}</button>
				</form>
				<p class="text-sm opacity-70">{log_out_everywhere_note()}</p>
			</div>
		</section>
	</div>
</div>
