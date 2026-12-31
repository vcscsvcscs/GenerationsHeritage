<script lang="ts">
	import { onMount } from 'svelte';
	import type { components } from '$lib/api/api.gen';
	import { getApp } from '$lib/app/state.svelte';
	import {
		error_generic,
		no_admins,
		remove,
		remove_admin_confirm,
		who_manages,
		who_manages_note
	} from '$lib/paraglide/messages';
	import { personName } from '$lib/recipe/model';
	import { getAdmins, removeAdmin } from './api';

	const { userId } = getApp();
	let admins: components['schemas']['Admin'][] | undefined = $state();
	let failed = $state(false);

	async function load() {
		const result = await getAdmins(userId);
		failed = !result.ok;
		if (result.ok) admins = result.data.admins ?? [];
	}

	async function drop(admin: components['schemas']['Admin']) {
		if (!confirm(remove_admin_confirm({ name: personName(admin) }))) return;
		const result = await removeAdmin(userId, admin.id!);
		if (result.ok) await load();
		else failed = true;
	}

	onMount(load);
</script>

<h2 class="card-title text-base">{who_manages()}</h2>
{#if failed}
	<div class="alert alert-error alert-soft" role="alert">{error_generic()}</div>
{/if}
{#if admins?.length === 0}
	<p>{no_admins()}</p>
{:else if admins}
	<p class="text-sm opacity-70">{who_manages_note()}</p>
	<ul>
		{#each admins as admin (admin.id)}
			<li class="flex min-h-11 items-center justify-between gap-2">
				<span class="min-w-0 truncate">{personName(admin)}</span>
				<button
					type="button"
					class="btn btn-sm btn-ghost text-error"
					aria-label="{remove()}: {personName(admin)}"
					onclick={() => drop(admin)}
				>
					{remove()}
				</button>
			</li>
		{/each}
	</ul>
{/if}
