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
		lineage,
		no_invites,
		child,
		parent,
		relationship_conflict,
		relationship_request,
		relationship_request_asked_by,
		relationship_request_siblings,
		relationship_request_sent,
		relationship_request_warning,
		sibling,
		spouse,
		withdraw_request
	} from '$lib/paraglide/messages';
	import { errorMessage } from '$lib/recipe/errors';
	import { isParentChild, LINEAGES } from '$lib/relationship/lineage';
	import { answerInvite } from './api';
	import EventSummary from './EventSummary.svelte';
	import { participantName, type Invite } from './model';

	let { onClose }: { onClose: () => void } = $props();

	const app = getApp();
	let busy = $state(false);
	let error: string | null = $state(null);

	const RELATIONS = { child, parent, sibling, spouse };

	const refresh = async () => {
		const failures = await Promise.all([app.events.loadInvites(), app.family.loadRequests()]);
		const status = failures.find((failure) => failure !== null) ?? null;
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

	async function answerRequest(id: string, accepting: boolean) {
		if (busy) return;
		busy = true;
		error = null;
		const status = await app.family.answerRequest(id, accepting);
		await refresh();
		if (status !== null) error = status === 409 ? relationship_conflict() : errorMessage(status);
		busy = false;
	}
</script>

<Dialog title={invitesLabel()} {onClose}>
	{#if error}
		<div class="alert alert-error alert-soft py-2 text-sm" role="alert">{error}</div>
	{/if}
	{#each app.family.requests as request (request.id)}
		<!-- Siblings are also asked when a child is added, then the child counts as the one asking. -->
		{@const asker = request.requested_by.id}
		{@const byOther = asker !== request.person1.id && asker !== request.person2.id}
		{@const names = {
			name: participantName(request.person2),
			relation: RELATIONS[request.type]().toLowerCase(),
			other: participantName(request.person1)
		}}
		<article class="bg-base-200 rounded-box flex flex-col gap-2 p-3">
			{#if request.can_answer}
				<p>
					{#if request.type === 'sibling'}
						{relationship_request_siblings(names)}
						{#if byOther}
							{relationship_request_asked_by({ inviter: participantName(request.requested_by) })}
						{/if}
					{:else}
						{relationship_request({ inviter: participantName(request.requested_by), ...names })}
					{/if}
				</p>
				<p class="text-sm opacity-70">{relationship_request_warning()}</p>
			{:else}
				<p>{relationship_request_sent(names)}</p>
			{/if}
			{#if isParentChild(request.type)}
				<p class="text-sm">
					<strong>{lineage()}:</strong>
					{LINEAGES[request.relationship?.lineage ?? 'biological']()}
				</p>
			{/if}
			<div class="flex justify-end gap-2">
				<button
					type="button"
					class="btn btn-sm"
					disabled={busy}
					onclick={() => answerRequest(request.id, false)}
				>
					{request.can_withdraw ? withdraw_request() : decline()}
				</button>
				{#if request.can_answer}
					<button
						type="button"
						class="btn btn-primary btn-sm"
						disabled={busy}
						onclick={() => answerRequest(request.id, true)}
					>
						{accept()}
					</button>
				{/if}
			</div>
		</article>
	{/each}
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
	{/each}
	{#if app.events.invites.length + app.family.requests.length === 0}
		<p class="py-6 text-center opacity-70">{no_invites()}</p>
	{/if}
</Dialog>
