<script lang="ts">
	import type { PageData } from './$types';
	import {
		register,
		title,
		family_tree,
		welcome,
		born,
		mothers_first_name,
		mothers_last_name,
		last_name,
		first_name,
		email,
		biological_sex,
		male,
		female,
		other,
		intersex,
		invite_code,
		have_invite_code
	} from '$lib/paraglide/messages';
	import AcceptNotice from '$lib/privacy/AcceptNotice.svelte';
	import { enhance } from '$app/forms';
	import FamilyTree from '../../highresolution_icon_no_background_croped.png';
	let {
		data,
		form
	}: {
		data: PageData;
		form: {
			message: string;
		};
	} = $props();

	let showInviteInput = $state(false);
</script>

<svelte:head>
	<title>{title({ page: register() })}</title>
</svelte:head>

<main class="flex min-h-dvh flex-col items-center justify-center px-4 py-16">
	<div class="card card-border border-base-300 bg-base-100 w-full max-w-2xl shadow-sm">
		<form method="POST" action="?/register" class="card-body gap-6 p-6 sm:p-8" use:enhance>
			<header class="flex items-center gap-4">
				<img
					src={FamilyTree}
					alt={family_tree()}
					class="rounded-field h-16 w-auto bg-white p-0.5"
				/>
				<div>
					<h1 class="text-2xl font-bold text-balance">{register()}</h1>
					<p class="text-base-content/75">{welcome()}</p>
				</div>
			</header>

			{#if form?.message}
				<div role="alert" class="alert alert-error alert-soft">{form.message}</div>
			{/if}

			<input type="hidden" name="google_id" value={data.props?.google_id} />
			<div class="grid gap-x-4 gap-y-3 sm:grid-cols-2">
				<div class="fieldset py-0">
					<label class="label" for="first_name">{first_name()}</label>
					<input
						class="input w-full"
						name="first_name"
						id="first_name"
						autocomplete="given-name"
						value={data.props?.first_name}
					/>
				</div>
				<div class="fieldset py-0">
					<label class="label" for="last_name">{last_name()}</label>
					<input
						class="input w-full"
						name="last_name"
						id="last_name"
						autocomplete="family-name"
						value={data.props?.last_name}
					/>
				</div>
				<div class="fieldset py-0 sm:col-span-2">
					<label class="label" for="email">{email()}</label>
					<input
						class="input w-full"
						name="email"
						id="email"
						type="email"
						autocomplete="email"
						value={data.props?.email}
					/>
				</div>
				<div class="fieldset py-0">
					<label class="label" for="birth_date">{born()}</label>
					<input
						class="input w-full"
						name="birth_date"
						id="birth_date"
						type="date"
						max="9999-12-31"
						autocomplete="bday"
					/>
				</div>
				<div class="fieldset py-0">
					<label class="label" for="biological_sex">{biological_sex()}</label>
					<select name="biological_sex" class="select w-full" id="biological_sex">
						<option value="male">{male()}</option>
						<option value="female">{female()}</option>
						<option value="intersex">{intersex()}</option>
						<option value="other">{other()}</option>
					</select>
				</div>
				<div class="fieldset py-0">
					<label class="label" for="mothers_first_name">{mothers_first_name()}</label>
					<input class="input w-full" name="mothers_first_name" id="mothers_first_name" />
				</div>
				<div class="fieldset py-0">
					<label class="label" for="mothers_last_name">{mothers_last_name()}</label>
					<input class="input w-full" name="mothers_last_name" id="mothers_last_name" />
				</div>
			</div>

			<div>
				<label class="flex cursor-pointer items-center gap-3 text-sm">
					<input type="checkbox" class="toggle toggle-sm" bind:checked={showInviteInput} />
					{have_invite_code()}
				</label>
				{#if showInviteInput}
					<input
						class="input mt-3 w-full"
						name="invite_code"
						aria-label={invite_code()}
						placeholder={invite_code()}
					/>
				{/if}
			</div>

			<div class="border-base-300 flex flex-col gap-4 border-t pt-5">
				<AcceptNotice />
				<button class="btn btn-primary btn-block">{register()}</button>
			</div>
		</form>
	</div>
</main>
