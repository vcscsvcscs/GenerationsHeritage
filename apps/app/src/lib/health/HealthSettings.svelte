<script lang="ts">
	import { untrack } from 'svelte';
	import { getApp } from '$lib/app/state.svelte';
	import {
		error_generic,
		health,
		health_consent_given,
		health_consent_none,
		health_consent_records,
		health_consent_unknown,
		health_review_start,
		retry,
		health_withdraw,
		health_withdraw_confirm
	} from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import { getRecords } from './api';
	import HealthReview from './HealthReview.svelte';

	const app = getApp();
	/** Whether there are records on the own profile, unset if that is not known. */
	let hasRecords: boolean | undefined = $state();
	let loading = $state(true);
	let reviewing = $state(false);
	let busy = $state(false);
	let failed = $state(false);

	async function load() {
		loading = true;
		const [, found] = await Promise.all([app.health.refresh(), getRecords(app.userId)]);
		hasRecords = found.ok ? found.data.records.length > 0 : undefined;
		loading = false;
	}

	// Also after a review, which may have deleted them.
	$effect(() => {
		void app.health.review;
		untrack(() => void load());
	});

	async function withdraw() {
		if (!confirm(health_withdraw_confirm())) return;
		busy = true;
		failed = !(await app.health.consent(false));
		if (!failed) app.highlight.clear();
		busy = false;
	}
</script>

<section class="card card-border border-base-300 bg-base-100">
	<div class="card-body gap-3 p-4">
		<h2 class="card-title text-base">{health()}</h2>
		{#if app.health.known && app.health.consentAt !== undefined}
			<p>
				{health_consent_given({
					date: new Date(app.health.consentAt * 1000).toLocaleDateString(languageTag(), {
						dateStyle: 'long'
					})
				})}
			</p>
			<button type="button" class="btn" disabled={busy} onclick={withdraw}>
				{health_withdraw()}
			</button>
		{:else if loading}
			<span class="loading loading-spinner loading-sm"></span>
		{:else if app.health.known && hasRecords === false}
			<p>{health_consent_none()}</p>
		{:else if app.health.known && hasRecords}
			<p>{health_consent_records()}</p>
			<button type="button" class="btn" onclick={() => (reviewing = true)}>
				{health_review_start()}
			</button>
		{:else}
			<p role="alert">{health_consent_unknown()}</p>
			<button type="button" class="btn" onclick={load}>{retry()}</button>
		{/if}
		{#if failed}
			<div class="alert alert-error alert-soft" role="alert">{error_generic()}</div>
		{/if}
	</div>
</section>

{#if reviewing}
	<HealthReview
		onClose={() => {
			reviewing = false;
			void load();
		}}
	/>
{/if}
