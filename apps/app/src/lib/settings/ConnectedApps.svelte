<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		apps_address,
		apps_can_change,
		apps_connected,
		apps_ends,
		apps_how,
		apps_none,
		apps_note,
		apps_title,
		apps_unavailable,
		connect_on_this_device_short,
		connect_publisher_unknown,
		copied,
		copy_ingredients as copy,
		disconnect,
		disconnect_app,
		disconnect_confirm
	} from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import type { Connection } from '$lib/server/mcp/connections';

	let { address, list }: { address: string; list: Connection[] | null } = $props();

	/** The store can take a minute to forget them, so they may still be in the list. */
	let ended: string[] = $state([]);
	let hasCopied = $state(false);
	const shown = $derived(list?.filter(({ id }) => !ended.includes(id)));

	const day = (seconds: number) =>
		new Date(seconds * 1000).toLocaleDateString(languageTag(), { dateStyle: 'long' });

	async function copyAddress() {
		try {
			await navigator.clipboard.writeText(address);
			hasCopied = true;
		} catch {
			// It can still be selected.
		}
	}
</script>

<section class="card card-border border-base-300 bg-base-100">
	<div class="card-body gap-3 p-4">
		<h2 class="card-title text-base">{apps_title()}</h2>
		{#if shown === undefined}
			<p role="alert">{apps_unavailable()}</p>
		{:else if shown.length === 0}
			<p>{apps_none()}</p>
		{:else}
			<ul class="divide-base-300 divide-y">
				{#each shown as app (app.id)}
					<li class="flex items-center justify-between gap-4 py-2">
						<div class="min-w-0">
							<!-- The app chose its name itself. bdi keeps it from rearranging the text around it. -->
							<p class="font-semibold break-words"><bdi>{app.name}</bdi></p>
							<p class="text-sm break-words opacity-70">
								{app.domain ??
									(app.onThisDevice ? connect_on_this_device_short() : connect_publisher_unknown())}
							</p>
							<p class="text-sm opacity-70">{apps_connected({ date: day(app.connectedAt) })}</p>
							{#if app.endsAt !== null}
								<p class="text-sm opacity-70">{apps_ends({ date: day(app.endsAt) })}</p>
							{/if}
							{#if app.canWrite}<p class="text-sm">{apps_can_change()}</p>{/if}
						</div>
						<form
							method="POST"
							action="?/disconnect"
							use:enhance={({ cancel }) => {
								if (!confirm(disconnect_confirm({ name: app.name }))) return cancel();
								return async ({ result, update }) => {
									if (result.type === 'success') ended.push(app.id);
									await update();
								};
							}}
						>
							<input type="hidden" name="id" value={app.id} />
							<button class="btn btn-sm" aria-label={disconnect_app({ name: app.name })}>
								{disconnect()}
							</button>
						</form>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="text-sm opacity-70">{apps_note()}</p>
		<p class="text-sm">{apps_how()}</p>
		<div class="flex gap-2">
			<input class="input input-sm flex-1" readonly value={address} aria-label={apps_address()} />
			<button type="button" class="btn btn-sm" onclick={copyAddress}>
				{hasCopied ? copied() : copy()}
			</button>
		</div>
	</div>
</section>
