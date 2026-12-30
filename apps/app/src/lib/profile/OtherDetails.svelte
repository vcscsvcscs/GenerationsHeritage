<script lang="ts">
	import {
		add_note,
		languages,
		notes,
		residence,
		theme,
		verified,
		yes
	} from '$lib/paraglide/messages';
	import {
		FIELDS,
		fieldText,
		languagesText,
		parseNumber,
		residenceText,
		roundNumber,
		type OnChange,
		type Person
	} from './fields';
	import LanguagesEditor from './editors/LanguagesEditor.svelte';
	import ListEditor from './editors/ListEditor.svelte';
	import ResidenceEditor from './editors/ResidenceEditor.svelte';

	export let person: Person;
	export let editorMode = false;
	export let onChange: OnChange;
	/** Notes are edited immutably: the objects are shared with the stored person. */
	function updateNote(index: number, key: 'title' | 'note', value: string) {
		onChange(
			'notes',
			(person.notes ?? []).map((n, idx) => (idx === index ? { ...n, [key]: value } : n))
		);
	}
</script>

<div class="mt-5 flex flex-col items-center justify-center gap-2">
	{#each person.notes ?? [] as note, i}
		<div class="card bg-base-100 relative w-full max-w-xl shadow-sm">
			<div class="card-body w-full p-4">
				{#if editorMode}
					<input
						type="text"
						class="input input-bordered input-sm mb-2 w-full"
						placeholder={theme()}
						value={note.title ?? ''}
						oninput={(e) => updateNote(i, 'title', e.currentTarget.value)}
					/>
					<textarea
						class="textarea textarea-bordered textarea-sm w-full"
						placeholder={notes()}
						value={note.note ?? ''}
						oninput={(e) => updateNote(i, 'note', e.currentTarget.value)}
					></textarea>
					<button
						type="button"
						class="btn btn-xs btn-ghost text-error absolute top-2 right-2 ml-2"
						aria-label="Remove note"
						onclick={() => {
							onChange(
								'notes',
								(person.notes ?? []).filter((_, idx) => idx !== i)
							);
						}}
					>
						&#10005;
					</button>
				{:else}
					<h2 class="card-title">{note.title}</h2>
					<p class="text-sm text-gray-500">{note.date}</p>
					<p>{note.note}</p>
				{/if}
			</div>
		</div>
	{/each}
	{#if editorMode}
		<button
			class="btn btn-accent btn-sm w-auto self-start"
			onclick={() => {
				const now = new Date();
				const formattedDate =
					now.getFullYear() +
					'-' +
					String(now.getMonth() + 1).padStart(2, '0') +
					'-' +
					String(now.getDate()).padStart(2, '0');
				onChange('notes', [...(person.notes ?? []), { title: '', note: '', date: formattedDate }]);
			}}
		>
			{add_note()}
		</button>
	{/if}
</div>
<div class="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
	{#each FIELDS as field (field.key)}
		{@const text = fieldText(field, person)}
		{@const id = `profile_${field.key}`}
		{@const hintId = field.hint ? `${id}_hint` : undefined}
		{#if editorMode}
			<div>
				{#if field.kind === 'list'}
					<p class="label font-semibold">{field.label()}:</p>
					<ListEditor
						items={person[field.key] ?? []}
						label={field.label()}
						describedby={hintId}
						onChange={(items) => onChange(field.key, items)}
					/>
				{:else}
					<label class="label font-semibold" for={id}>
						{field.label()}{field.kind === 'number' ? ` (${field.unit})` : ''}:
					</label>
					{#if field.kind === 'number'}
						{@const value = person[field.key]}
						<input
							{id}
							type="number"
							min="0"
							step="0.1"
							class="input input-bordered input-sm w-full"
							value={value == null ? '' : roundNumber(value)}
							onchange={(e) => onChange(field.key, parseNumber(e.currentTarget.value))}
						/>
					{:else}
						<input
							{id}
							type="text"
							class="input input-bordered input-sm w-full"
							aria-describedby={hintId}
							list={field.suggestions && `${id}_suggestions`}
							value={person[field.key] ?? ''}
							oninput={(e) => onChange(field.key, e.currentTarget.value)}
						/>
						{#if field.suggestions}
							<datalist id="{id}_suggestions">
								{#each field.suggestions(person) as suggestion (suggestion)}
									<option value={suggestion}></option>
								{/each}
							</datalist>
						{/if}
					{/if}
				{/if}
				{#if field.hint}
					<p id={hintId} class="mt-1 text-xs opacity-70">{field.hint()}</p>
				{/if}
			</div>
		{:else if text}
			<div>
				<p class="label font-semibold">{field.label()}:</p>
				<p class="break-words">{text}</p>
			</div>
		{/if}
	{/each}
	{#if editorMode}
		<div>
			<p class="label font-semibold">{residence()}:</p>
			<ResidenceEditor
				residence={person.residence ?? {}}
				onChange={(value) => onChange('residence', value)}
			/>
		</div>
		<div>
			<p class="label font-semibold">{languages()}:</p>
			<LanguagesEditor
				items={person.languages ?? []}
				onChange={(items) => onChange('languages', items)}
			/>
		</div>
	{:else}
		{#each [{ label: residence(), text: residenceText(person.residence) }, { label: languages(), text: languagesText(person.languages) }, { label: verified(), text: person.verified ? yes() : '' }] as { label, text } (label)}
			{#if text}
				<div>
					<p class="label font-semibold">{label}:</p>
					<p class="break-words">{text}</p>
				</div>
			{/if}
		{/each}
	{/if}
</div>
