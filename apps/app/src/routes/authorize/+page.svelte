<script lang="ts">
	import { personName } from '$lib/name';
	import {
		connect_account,
		connect_allow,
		connect_can_read,
		connect_can_write,
		connect_can_write_note,
		connect_cannot,
		connect_destination,
		connect_ends,
		connect_intro,
		connect_on_this_device,
		connect_provider,
		connect_publisher,
		connect_publisher_unknown,
		connect_title,
		deny,
		read_privacy_notice,
		title
	} from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';

	let { data, form } = $props();
</script>

<svelte:head>
	<title>{title({ page: connect_title() })}</title>
</svelte:head>

<main class="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-4">
	<div class="card bg-base-100 shadow-xl">
		<div class="card-body gap-4">
			<h1 class="card-title">{connect_title()}</h1>
			{#if 'problem' in data}
				<p role="alert">{data.problem}</p>
			{:else}
				{#if form?.message}
					<div class="alert alert-error alert-soft" role="alert">{form.message}</div>
				{/if}
				<p>{connect_intro()}</p>
				<!-- The app chose its name itself. bdi keeps it from rearranging the text around it. -->
				<p class="text-xl font-bold break-words"><bdi>{data.app.name}</bdi></p>
				<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
					<dt>{connect_publisher()}</dt>
					<dd class="font-semibold break-all">
						{#if data.app.domain}{data.app.domain}{:else}
							<span class="break-normal">{connect_publisher_unknown()}</span>
						{/if}
					</dd>
					<dt>{connect_destination()}</dt>
					<dd class="font-semibold break-all">{data.app.redirectHost}</dd>
					<dt>{connect_account()}</dt>
					<dd class="font-semibold">{personName(data.me)}</dd>
				</dl>
				{#if data.app.onThisDevice}
					<div class="alert alert-warning alert-soft" role="note">{connect_on_this_device()}</div>
				{/if}
				<ul class="list-disc pl-5 text-sm">
					<li>{connect_can_read()}</li>
					<li>{connect_cannot()}</li>
					<li>{connect_provider()}</li>
					<li>{connect_ends()}</li>
				</ul>
				<a class="link text-sm" href="/privacy" hreflang={languageTag()} target="_blank"
					>{read_privacy_notice()}</a
				>
				<form method="POST" class="flex flex-col gap-2">
					<input type="hidden" name="handle" value={data.handle} />
					<input type="hidden" name="user" value={data.me.id} />
					<label class="border-base-300 rounded-box flex gap-3 border p-3 text-sm">
						<input type="checkbox" name="write" class="checkbox checkbox-sm" autocomplete="off" />
						<span>
							<span class="font-semibold">{connect_can_write()}</span><br />
							{connect_can_write_note()}
						</span>
					</label>
					<button class="btn btn-primary" name="decision" value="allow">{connect_allow()}</button>
					<button class="btn" name="decision" value="deny">{deny()}</button>
				</form>
			{/if}
		</div>
	</div>
</main>
