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
		GROUPS,
		fieldText,
		languagesText,
		parseNumber,
		residenceText,
		roundNumber,
		type Group,
		type OnChange,
		type Person
	} from './fields';
	import LanguagesEditor from './editors/LanguagesEditor.svelte';
	import ListEditor from './editors/ListEditor.svelte';
	import ResidenceEditor from './editors/ResidenceEditor.svelte';

	export let person: Person;
	export let editorMode = false;
	export let onChange: OnChange;
	/** Also lists what is not filled in. Not for a profile that did not come as a whole. */
	export let showEmpty = false;

	const isGroupFilled = (group: Group, person: Person) =>
		FIELDS.some((field) => field.group === group && fieldText(field, person)) ||
		(group === 'names' && !!person.verified) ||
		(group === 'places' && !!residenceText(person.residence)) ||
		(group === 'work' && !!languagesText(person.languages));
	$: groups = (Object.entries(GROUPS) as [Group, () => string][]).filter(
		([group]) => editorMode || showEmpty || isGroupFilled(group, person)
	);

	/** Notes are edited immutably: the objects are shared with the stored person. */
	function updateNote(index: number, key: 'title' | 'note', value: string) {
		onChange(
			'notes',
			(person.notes ?? []).map((n, idx) => (idx === index ? { ...n, [key]: value } : n))
		);
	}
</script>

{#snippet value(label: string, text: string)}
	{#if text || showEmpty}
		<div>
			<dt class="text-base-content/70 text-sm">{label}</dt>
			<dd class={['wrap-anywhere', !text && 'text-base-content/60']}>{text || '–'}</dd>
		</div>
	{/if}
{/snippet}

<div class="mt-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
	{#each groups as [group, label] (group)}
		<section class="card card-border border-base-300">
			<div class="card-body gap-3 p-4">
				<h3 class="font-semibold">{label()}</h3>
				<svelte:element
					this={editorMode ? 'div' : 'dl'}
					class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2"
				>
					{#each FIELDS.filter((field) => field.group === group) as field (field.key)}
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
						{:else}
							{@render value(field.label(), text)}
						{/if}
					{/each}

					{#if group === 'names' && !editorMode && person.verified}
						{@render value(verified(), yes())}
					{:else if group === 'places'}
						{#if editorMode}
							<div class="sm:col-span-2">
								<p class="label font-semibold">{residence()}:</p>
								<ResidenceEditor
									residence={person.residence ?? {}}
									onChange={(value) => onChange('residence', value)}
								/>
							</div>
						{:else}
							{@render value(residence(), residenceText(person.residence))}
						{/if}
					{:else if group === 'work'}
						{#if editorMode}
							<div class="sm:col-span-2">
								<p class="label font-semibold">{languages()}:</p>
								<LanguagesEditor
									items={person.languages ?? []}
									onChange={(items) => onChange('languages', items)}
								/>
							</div>
						{:else}
							{@render value(languages(), languagesText(person.languages))}
						{/if}
					{/if}
				</svelte:element>
			</div>
		</section>
	{/each}
</div>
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
					<p class="text-base-content/70 text-sm">{note.date}</p>
					<p>{note.note}</p>
				{/if}
			</div>
		</div>
	{/each}
	{#if editorMode}
		<button
			class="btn btn-sm w-auto self-start"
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
