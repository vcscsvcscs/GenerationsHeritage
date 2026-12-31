<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		accept_and_continue,
		delete_account,
		download_data,
		logout,
		notice_changed_text,
		notice_changed_title,
		title
	} from '$lib/paraglide/messages';
	import { fullPageRedirect } from '$lib/fullPageRedirect';
	import AcceptNotice from '$lib/privacy/AcceptNotice.svelte';
	import DeleteAccount from '$lib/settings/DeleteAccount.svelte';

	let { data, form } = $props();
	let deleting = $state(false);
</script>

<svelte:head>
	<title>{title({ page: notice_changed_title() })}</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-4">
	<div class="card bg-base-100 shadow-xl">
		<div class="card-body gap-4">
			<h1 class="card-title">{notice_changed_title()}</h1>
			<p>{notice_changed_text()}</p>
			{#if form?.message}
				<div class="alert alert-error alert-soft" role="alert">{form.message}</div>
			{/if}
			<form method="POST" class="flex flex-col gap-4" use:enhance={fullPageRedirect}>
				<AcceptNotice />
				<button class="btn btn-primary">{accept_and_continue()}</button>
			</form>
			<!-- Neither needs the notice to be accepted. -->
			<a class="btn" href="/api/account/export" download data-sveltekit-reload>
				{download_data()}
			</a>
			<button type="button" class="btn" onclick={() => (deleting = true)}>
				{delete_account()}
			</button>
			<!-- Preloading would log out already on hover. -->
			<a class="btn" href="/logout" data-sveltekit-preload-data="off" data-sveltekit-reload>
				{logout()}
			</a>
		</div>
	</div>
</main>

{#if deleting}
	<DeleteAccount managed={data.managed} onClose={() => (deleting = false)} />
{/if}
