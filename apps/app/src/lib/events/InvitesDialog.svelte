<script lang="ts">
	import { onMount } from 'svelte';
	import { getApp } from '$lib/app/state.svelte';
	import Dialog from '$lib/Dialog.svelte';
	import {
		accept,
		decline,
		invited_by,
		invited_by_for,
		invites as invitesLabel,
		no_invites
	} from '$lib/paraglide/messages';
	import { errorMessage } from '$lib/recipe/errors';
	import { answerInvite } from './api';
	import EventSummary from './EventSummary.svelte';
	import { participantName, type Invite } from './model';

	let { onClose }: { onClose: () => void } = $props();

	const app = getApp();
	let busy = $state(false);
	let error: string | null = $state(null);

	const refresh = async () => {
		const status = await app.events.loadInvites();
		if (status !== null) error = errorMessage(status);
	};
	onMount(refresh);

	async function answer(invite: Invite, accepting: boolean) {
		if (busy) return;
		busy = true;
		error = null;
		const result = await answerInvite(invite.event.id, invite.person.id!, accepting);
		if (result.ok) app.events.set(result.data);
		else error = errorMessage(result.status);
		await refresh();
		busy = false;
	}
</script>

<Dialog title={invitesLabel()} {onClose}>
	{#if error}
		<div class="alert alert-error alert-soft py-2 text-sm" role="alert">{error}</div>
	{/if}
	{#each app.events.invites as invite (invite.event.id + invite.person.id)}
		<article class="flex flex-col gap-2">
			<p class="text-sm">
				{invite.is_me
					? invited_by({ name: participantName(invite.invited_by) })
					: invited_by_for({
							inviter: participantName(invite.invited_by),
							name: participantName(invite.person)
						})}
			</p>
			<EventSummary event={invite.event} onclick={() => app.openEvent(invite.event)} />
			<div class="flex justify-end gap-2">
				<button
					type="button"
					class="btn btn-sm"
					disabled={busy}
					onclick={() => answer(invite, false)}
				>
					{decline()}
				</button>
				<button
					type="button"
					class="btn btn-primary btn-sm"
					disabled={busy}
					onclick={() => answer(invite, true)}
				>
					{accept()}
				</button>
			</div>
		</article>
	{:else}
		<p class="py-6 text-center opacity-70">{no_invites()}</p>
	{/each}
</Dialog>
