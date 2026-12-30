<script lang="ts">
	import type { components } from '$lib/api/api.gen';
	import { v4 as uuidv4 } from 'uuid';
	import {
		male,
		female,
		intersex,
		other,
		unknown,
		biological_sex,
		born,
		died,
		email,
		first_name,
		id,
		last_name,
		middle_name,
		mothers_first_name,
		mothers_last_name,
		profile_picture,
		create_invite_code,
		invite_code,
		phone
	} from '$lib/paraglide/messages';
	import ImageUploadField from '$lib/media/ImageUploadField.svelte';
	import type { UploadFn } from '$lib/media/uploadMedia';
	import { callMessageFunction } from '$lib/i18n';
	import type { MessageKeys } from '$lib/i18n';

	export let person: components['schemas']['PersonProperties'] & {
		id?: string;
	};
	export let editorMode = false;
	/** Leaves out the empty rows of what was not sent. */
	export let restricted = false;
	export let onChange: <K extends keyof components['schemas']['PersonProperties']>(
		field: K,
		value: components['schemas']['PersonProperties'][K]
	) => void;
	export let onRemoveMedia: (url: string) => void = () => {};
	/** Uploads a profile picture and resolves with its url. */
	export let uploadPicture: UploadFn;
	let new_invite_code: string | undefined;
</script>

<div class="flex flex-col gap-6 md:flex-row">
	<div class="flex flex-shrink-0 flex-col items-center gap-2">
		<ImageUploadField
			value={person.profile_picture}
			{editorMode}
			alt={profile_picture()}
			upload={uploadPicture}
			{onRemoveMedia}
			onChange={(url) => {
				onChange('profile_picture', url);
			}}
		/>
	</div>
	<div class="grid flex-1 grid-cols-1 gap-4 md:grid-cols-2">
		<div class="flex flex-col gap-2">
			<p>
				<strong>{first_name()}: </strong>
				{#if editorMode}<input
						value={person.first_name ?? ''}
						oninput={(e) => onChange('first_name', e.currentTarget.value)}
						class="input input-sm input-bordered w-full"
					/>{:else}{person.first_name ?? '-'}{/if}
			</p>
			<p>
				<strong>{last_name()}: </strong>
				{#if editorMode}<input
						value={person.last_name ?? ''}
						oninput={(e) => onChange('last_name', e.currentTarget.value)}
						class="input input-sm input-bordered w-full"
					/>{:else}{person.last_name ?? '-'}{/if}
			</p>
			{#if !restricted || person.middle_name}
				<p>
					<strong>{middle_name()}:</strong>
					{#if editorMode}<input
							value={person.middle_name ?? ''}
							oninput={(e) => onChange('middle_name', e.currentTarget.value)}
							class="input input-sm input-bordered w-full"
						/>{:else}{person.middle_name ?? '-'}{/if}
				</p>
			{/if}
			<p>
				<strong>{born()}: </strong>
				{#if editorMode}<input
						type="date"
						max="9999-12-31"
						class="input input-sm input-bordered w-full"
						id="birth_date"
						aria-label={born()}
						value={person.born ?? ''}
						onchange={(e) => {
							// The date of birth cannot be removed, only changed.
							if (e.currentTarget.value) onChange('born', e.currentTarget.value);
						}}
						onblur={(e) => {
							if (!e.currentTarget.value) e.currentTarget.value = person.born ?? '';
						}}
					/>
				{:else}{person.born ?? '-'}{/if}
			</p>
			{#if !restricted || person.died}
				<p>
					<strong>{died()}: </strong>
					{#if editorMode}<input
							type="date"
							max="9999-12-31"
							class="input input-sm input-bordered w-full"
							id="death_date"
							aria-label={died()}
							value={person.died ?? ''}
							onchange={(e) => onChange('died', e.currentTarget.value || null)}
						/>{:else}{person.died ?? '-'}{/if}
				</p>
			{/if}
			<p>
				<strong>{biological_sex()}: </strong>
				{#if editorMode}
					<select
						name="biological_sex"
						class="select select-bordered select-sm w-full"
						id="biological_sex"
						value={person.biological_sex ?? ''}
						onchange={(e) =>
							onChange(
								'biological_sex',
								e.currentTarget.value as 'male' | 'female' | 'intersex' | 'unknown' | 'other'
							)}
						placeholder={biological_sex()}
					>
						<option value="male">{male()} </option>
						<option value="female">{female()} </option>
						<option value="intersex">{intersex()} </option>
						<option value="other">{other()} </option>
						<option value="unknown">{unknown()} </option>
					</select>
				{:else}{person.biological_sex
						? callMessageFunction(person.biological_sex as MessageKeys)
						: '-'}{/if}
			</p>
		</div>
		<div class="flex flex-col gap-2">
			{#if !restricted}
				<p>
					<strong>{email()}:</strong>
					{#if editorMode}<input
							value={person.email ?? ''}
							oninput={(e) => onChange('email', e.currentTarget.value)}
							class="input input-sm input-bordered w-full"
						/>{:else}{person.email ?? '-'}{/if}
				</p>
				<p>
					<strong>{phone()}:</strong>
					{#if editorMode}<input
							value={person.phone ?? ''}
							oninput={(e) => onChange('phone', e.currentTarget.value)}
							class="input input-sm input-bordered w-full"
						/>{:else}{person.phone ?? '-'}{/if}
				</p>
				<p>
					<strong>{mothers_first_name()}:</strong>
					{#if editorMode}<input
							value={person.mothers_first_name ?? ''}
							oninput={(e) => onChange('mothers_first_name', e.currentTarget.value)}
							class="input input-sm input-bordered w-full"
						/>{:else}{person.mothers_first_name ?? '-'}{/if}
				</p>
				<p>
					<strong>{mothers_last_name()}:</strong>
					{#if editorMode}<input
							value={person.mothers_last_name ?? ''}
							oninput={(e) => onChange('mothers_last_name', e.currentTarget.value)}
							class="input input-sm input-bordered w-full"
						/>{:else}{person.mothers_last_name ?? '-'}{/if}
				</p>
			{/if}
			<p><strong>{id()}: </strong>{' ' + (person.id ?? '-')}</p>
			{#if !restricted}
				<p><strong>Limit: </strong>{' ' + (person.limit ?? '-')}</p>
			{/if}
			{#if editorMode && (person.google_id === undefined || person.google_id === null || person.google_id === '')}
				{#if new_invite_code === undefined}
					<button
						class="btn btn-soft btn-accent btn-m"
						onclick={() => {
							new_invite_code = uuidv4();
							onChange('invite_code', new_invite_code);
						}}>{create_invite_code()}</button
					>
				{:else}
					<p>
						<strong>{invite_code()}:</strong>{new_invite_code}
					</p>
				{/if}
			{/if}
		</div>
	</div>
</div>
