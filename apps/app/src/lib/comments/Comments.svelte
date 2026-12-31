<script lang="ts">
	import { onMount } from 'svelte';
	import PersonAvatar from '$lib/recipe/PersonAvatar.svelte';
	import {
		comments as commentsLabel,
		add_comment,
		post_comment,
		no_comments,
		comment_edited,
		delete_action as deleteLabel,
		edit,
		save,
		cancel,
		was_there
	} from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import { participantName } from '$lib/events/model';
	import { errorMessage } from '$lib/recipe/errors';
	import { formatUnixSeconds } from '$lib/recipe/model';
	import type { ApiResult } from '$lib/api/call';
	import { sortComments, type CommentEntry, type CommentSource } from './api';

	let {
		source,
		title = commentsLabel(),
		placeholder = add_comment(),
		onCount = () => {}
	}: {
		/** Read once: wrap this component in a key block to show the comments of something else. */
		source: CommentSource;
		title?: string;
		placeholder?: string;
		/** Called with the number of comments when it changed. */
		onCount?: (count: number) => void;
	} = $props();

	let comments: CommentEntry[] = $state.raw([]);
	let isLoading = $state(true);
	let busy = $state(false);
	let error: string | null = $state(null);
	let newMessage = $state('');
	let editing = $state(false);
	let editMessage = $state('');

	const mine = $derived(comments.find((comment) => comment.is_mine));

	onMount(async () => {
		const result = await source.list();
		if (result.ok) comments = sortComments(result.data);
		else error = errorMessage(result.status);
		isLoading = false;
	});

	/** Runs a change and reports whether it worked. */
	async function change<T>(run: () => Promise<ApiResult<T>>, apply: (data: T) => void) {
		if (busy) return;
		busy = true;
		error = null;
		const result = await run();
		if (result.ok) {
			const before = comments.length;
			apply(result.data);
			if (comments.length !== before) onCount(comments.length);
		} else {
			error = errorMessage(result.status);
		}
		busy = false;
	}

	const replaceMine = (comment: CommentEntry) =>
		(comments = sortComments([...comments.filter((c) => !c.is_mine), comment]));

	const submit = () =>
		change(
			() => source.post(newMessage),
			(comment) => {
				replaceMine(comment);
				newMessage = '';
			}
		);

	const saveEdit = () =>
		change(
			() => source.edit(editMessage),
			(comment) => {
				replaceMine(comment);
				editing = false;
			}
		);

	const remove = () =>
		change(
			async () => {
				const result = await source.remove();
				// Already gone is fine too.
				return !result.ok && result.status === 404 ? { ok: true, data: undefined } : result;
			},
			() => {
				comments = comments.filter((c) => !c.is_mine);
				editing = false;
			}
		);
</script>

<section class="flex flex-col gap-2">
	<h4 class="text-base font-bold">{title}</h4>

	{#if error}
		<div class="alert alert-error alert-soft py-2 text-sm" role="alert">{error}</div>
	{/if}

	{#if isLoading}
		<span class="loading loading-spinner"></span>
	{:else if comments.length === 0}
		<p class="text-base-content/60 text-sm">{no_comments()}</p>
	{:else}
		<ul class="flex flex-col gap-2">
			{#each comments as c (c.id)}
				<li class="bg-base-200 rounded-box p-3">
					<div class="text-base-content/60 flex items-center gap-2 text-xs">
						<PersonAvatar person={c.commenter} />
						<span class="font-semibold">{participantName(c.commenter)}</span>
						{#if c.was_there}
							<span class="badge badge-soft badge-primary badge-xs">{was_there()}</span>
						{/if}
						<span>{formatUnixSeconds(c.sent_at, languageTag()) ?? ''}</span>
						{#if c.edited}
							<span class="italic">
								({comment_edited()}
								{formatUnixSeconds(c.edited, languageTag())})
							</span>
						{/if}
					</div>
					{#if editing && c.is_mine}
						<textarea
							class="textarea textarea-bordered mt-2 w-full"
							aria-label={edit()}
							maxlength="5000"
							rows="2"
							bind:value={editMessage}
						></textarea>
						<div class="mt-1 flex justify-end gap-2">
							<button class="btn btn-ghost btn-xs" onclick={() => (editing = false)}>
								{cancel()}
							</button>
							<button
								class="btn btn-primary btn-xs"
								onclick={saveEdit}
								disabled={busy || editMessage.trim() === ''}
							>
								{save()}
							</button>
						</div>
					{:else}
						<p class="mt-1 text-sm whitespace-pre-wrap">{c.message}</p>
						{#if c.is_mine}
							<div class="mt-1 flex justify-end gap-2">
								<button
									class="btn btn-ghost btn-xs"
									onclick={() => {
										editMessage = c.message;
										editing = true;
									}}
									disabled={busy}
								>
									{edit()}
								</button>
								<button class="btn btn-ghost btn-xs text-error" onclick={remove} disabled={busy}>
									{deleteLabel()}
								</button>
							</div>
						{/if}
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if !isLoading && !mine}
		<textarea
			class="textarea textarea-bordered w-full"
			aria-label={placeholder}
			maxlength="5000"
			rows="2"
			{placeholder}
			bind:value={newMessage}
		></textarea>
		<div class="flex justify-end">
			<button
				class="btn btn-primary btn-sm"
				onclick={submit}
				disabled={busy || newMessage.trim() === ''}
			>
				{post_comment()}
			</button>
		</div>
	{/if}
</section>
