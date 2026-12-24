<script lang="ts">
	import { onMount } from 'svelte';
	import { getApp } from '$lib/app/state.svelte';
	import Dialog from '$lib/Dialog.svelte';
	import {
		error_generic,
		health_consent_accept,
		health_consent_keep,
		health_review_delete,
		health_review_delete_confirm,
		health_review_done,
		health_review_intro,
		health_review_later,
		health_review_start,
		health_review_title
	} from '$lib/paraglide/messages';
	import { getRecords } from './api';
	import ConsentStep from './ConsentStep.svelte';
	import HealthSection from './HealthSection.svelte';
	import { deleteAllRecords } from './records.svelte';

	let { onClose }: { onClose: () => void } = $props();

	const app = getApp();
	let step: 'intro' | 'review' | 'consent' = $state('intro');
	let busy = $state(false);
	let failed = $state(false);
	/** Loads the list again after records could not all be deleted. */
	let attempt = $state(0);

	onMount(() => {
		app.health.startAsking();
		void app.health.refresh();
	});

	async function run(action: () => Promise<boolean>) {
		busy = true;
		failed = false;
		failed = !(await action());
		busy = false;
	}

	async function finish(): Promise<boolean> {
		if (!(await app.health.finishReview())) return false;
		onClose();
		return true;
	}

	/** Records may only stay with consent. */
	const done = () =>
		run(async () => {
			const found = await getRecords(app.userId);
			if (!found.ok || !(await app.health.refresh())) return false;
			if (found.data.records.length === 0 || app.health.consentAt !== undefined) return finish();
			app.health.startAsking();
			step = 'consent';
			return true;
		});

	const consent = () => run(async () => (await app.health.consent(true)) && finish());

	function deleteAll() {
		if (!confirm(health_review_delete_confirm())) return;
		void run(async () => {
			const deleted = await deleteAllRecords(app.userId);
			// Some may be gone even if not all are.
			app.highlight.clear();
			if (deleted) return finish();
			attempt += 1;
			return false;
		});
	}
</script>

<!-- Closing it asks again the next time. Only finishing the review does not. -->
<Dialog title={health_review_title()} onClose={() => !busy && onClose()}>
	{#if step === 'consent'}
		<p class="font-semibold">{health_consent_keep()}</p>
		<ConsentStep />
	{:else}
		<p>{health_review_intro()}</p>
		{#if step === 'review'}
			{#key attempt}
				<HealthSection personId={app.userId} />
			{/key}
		{/if}
	{/if}
	{#if failed}
		<div class="alert alert-error alert-soft" role="alert">{error_generic()}</div>
	{/if}

	{#snippet actions()}
		<button type="button" class="btn btn-ghost" disabled={busy} onclick={onClose}>
			{health_review_later()}
		</button>
		{#if step !== 'review'}
			<button type="button" class="btn text-error" disabled={busy} onclick={deleteAll}>
				{health_review_delete()}
			</button>
		{/if}
		{#if step === 'intro'}
			<button
				type="button"
				class="btn btn-primary"
				disabled={busy}
				onclick={() => (step = 'review')}
			>
				{health_review_start()}
			</button>
		{:else if step === 'review'}
			<button type="button" class="btn btn-primary" disabled={busy} onclick={done}>
				{health_review_done()}
			</button>
		{:else}
			<button
				type="button"
				class="btn btn-primary"
				disabled={busy || !app.health.accepted}
				onclick={consent}
			>
				{health_consent_accept()}
			</button>
		{/if}
	{/snippet}
</Dialog>
