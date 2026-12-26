<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import {
		back,
		category as categoryLabel,
		health_add_name,
		health_add_new,
		health_add_term,
		health_change_condition,
		health_condition,
		health_condition_hint,
		health_exists,
		health_name,
		health_name_language,
		health_name_warning,
		health_no_results,
		health_results_count,
		health_searching,
		health_similar,
		health_use_it,
		search
	} from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import { errorMessage } from '$lib/recipe/errors';
	import {
		addName,
		createTerm,
		existingTerm,
		searchTerms,
		type ConditionCategory,
		type ConditionName,
		type ConditionTerm
	} from './api';
	import { CATEGORIES, otherNames, presetLanguage, termName } from './model';
	import { createTermSearch, MIN_QUERY, type TermSearchState } from './termSearch';

	let {
		term,
		onPick,
		onPending
	}: {
		term: ConditionTerm | null;
		onPick: (term: ConditionTerm | null) => void;
		/** Whether another name is typed but not added yet. */
		onPending: (pending: boolean) => void;
	} = $props();

	const id = $props.id();
	const listId = `${id}-list`;
	/** The languages names can have. */
	const LANGUAGES: Record<ConditionName['language'], string> = { hu: 'Magyar', en: 'English' };

	let mode: 'pick' | 'new' | 'name' = $state('pick');
	let query = $state('');
	let found: TermSearchState = $state.raw({ status: 'short', terms: [] });
	let open = $state(false);
	let active = $state(-1);
	let name = $state('');
	let category: ConditionCategory = $state('condition');
	let language: ConditionName['language'] = $state(languageTag());
	let similar: TermSearchState = $state.raw({ status: 'short', terms: [] });
	let taken: ConditionTerm | undefined = $state.raw();
	let busy = $state(false);
	let error: string | null = $state(null);
	let root: HTMLDivElement;

	const combo = createTermSearch(searchTerms, (state) => {
		found = state;
		active = -1;
	});
	const lookalikes = createTermSearch(searchTerms, (state) => (similar = state));
	onDestroy(() => {
		combo.cancel();
		lookalikes.cancel();
	});

	$effect(() => {
		onPending(mode === 'name' && name.trim() !== '');
		return () => onPending(false);
	});

	const expanded = $derived(open && found.terms.length > 0);

	/** The part that was used is gone afterwards, so the focus moves to what replaces it. */
	async function show(next: typeof mode) {
		mode = next;
		taken = undefined;
		error = null;
		await tick();
		root.querySelector<HTMLElement>('[data-first]')?.focus();
	}

	async function pick(picked: ConditionTerm | null) {
		onPick(picked);
		open = false;
		query = '';
		combo.query('');
		await show('pick');
	}

	function type(text: string) {
		query = text;
		open = true;
		combo.query(text);
	}

	async function move(step: number) {
		open = true;
		if (found.terms.length === 0) return;
		active = (active + step + found.terms.length) % found.terms.length;
		await tick();
		document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
	}

	function keydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			void move(event.key === 'ArrowDown' ? 1 : active < 0 ? 0 : -1);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			if (expanded && active >= 0) void pick(found.terms[active]);
		} else if (event.key === 'Escape' && expanded) {
			// Only closes the list, not the dialog around it.
			event.preventDefault();
			open = false;
		}
	}

	function startNew() {
		name = query.trim();
		language = presetLanguage(languageTag());
		lookalikes.query(name);
		void show('new');
	}

	function startName() {
		name = '';
		language = presetLanguage(languageTag(), term);
		void show('name');
	}

	async function submit() {
		if (busy || name.trim().length < MIN_QUERY) return;
		busy = true;
		error = null;
		taken = undefined;
		const result =
			mode === 'name'
				? await addName(term!.id, { name, language })
				: await createTerm({ name, language, category });
		busy = false;
		if (result.ok) return pick(result.data);
		taken = existingTerm(result);
		if (!taken) error = errorMessage(result.status);
	}
</script>

{#snippet summary(of: ConditionTerm)}
	<span class="flex min-w-0 flex-1 flex-col text-left">
		<span class="wrap-anywhere font-semibold">{termName(of, languageTag())}</span>
		{#if of.names.length > 1}
			<span class="wrap-anywhere text-sm opacity-70">
				{otherNames(of, languageTag()).join(', ')}
			</span>
		{/if}
	</span>
	<span class="badge badge-ghost badge-sm shrink-0">{CATEGORIES[of.category]()}</span>
{/snippet}

<div class="flex min-w-0 flex-col gap-2" bind:this={root}>
	{#if mode === 'pick' && term}
		<span class="text-sm">{health_condition()}</span>
		<div class="border-base-300 rounded-box flex items-center gap-2 border p-3">
			{@render summary(term)}
		</div>
		<div class="flex flex-wrap gap-2">
			<button type="button" class="btn btn-sm" data-first onclick={() => pick(null)}>
				{health_change_condition()}
			</button>
			<button type="button" class="btn btn-sm btn-ghost" onclick={startName}>
				{health_add_name()}
			</button>
		</div>
	{:else if mode === 'pick'}
		<label class="text-sm" for="{id}-input">{health_condition()}</label>
		<input
			id="{id}-input"
			data-first
			type="text"
			role="combobox"
			class="input input-bordered w-full"
			autocomplete="off"
			spellcheck="false"
			maxlength="80"
			placeholder={search()}
			aria-autocomplete="list"
			aria-expanded={expanded}
			aria-controls={listId}
			aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
			aria-describedby="{id}-status"
			value={query}
			oninput={(e) => type(e.currentTarget.value)}
			onfocus={() => (open = true)}
			onblur={() => (open = false)}
			onkeydown={keydown}
		/>
		<ul
			id={listId}
			role="listbox"
			aria-label={health_condition()}
			class="border-base-300 rounded-box max-h-56 overflow-y-auto border"
			hidden={!expanded}
			onmousedown={(e) => e.preventDefault()}
		>
			{#each found.terms as option, index (option.id)}
				<!-- The keyboard is handled by the input, which keeps the focus. -->
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<li
					id="{listId}-{index}"
					role="option"
					aria-selected={index === active}
					class="hover:bg-base-200 flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 {index ===
					active
						? 'bg-base-300'
						: ''}"
					onclick={() => pick(option)}
				>
					{@render summary(option)}
				</li>
			{/each}
		</ul>
		<p id="{id}-status" class="text-sm opacity-70" role="status">
			{#if found.status === 'short'}
				{health_condition_hint()}
			{:else if found.status === 'searching'}
				{health_searching()}
			{:else if found.status === 'done' && found.terms.length === 0}
				{health_no_results()}
			{:else if found.status === 'done'}
				<span class="sr-only">{health_results_count({ count: found.terms.length })}</span>
			{/if}
		</p>
		{#if found.status === 'failed'}
			<p class="text-error text-sm" role="alert">{errorMessage(0)}</p>
		{/if}
		{#if found.status === 'done'}
			<button type="button" class="btn btn-sm btn-outline self-start" onclick={startNew}>
				{health_add_new()}
			</button>
		{/if}
	{:else}
		<fieldset class="border-base-300 rounded-box flex min-w-0 flex-col gap-3 border p-3">
			<legend class="px-1 font-semibold">
				{mode === 'new' ? health_add_term() : health_add_name()}
			</legend>
			{#if mode === 'name' && term}
				<p class="wrap-anywhere text-sm">{term.names.map((n) => n.name).join(', ')}</p>
			{/if}
			<label class="flex flex-col gap-1">
				<span class="text-sm">{health_name()}</span>
				<input
					type="text"
					data-first
					class="input input-bordered w-full"
					maxlength="80"
					autocomplete="off"
					aria-describedby="{id}-warning"
					value={name}
					oninput={(e) => {
						name = e.currentTarget.value;
						taken = undefined;
						if (mode === 'new') lookalikes.query(name);
					}}
					onkeydown={(e) => {
						if (e.key !== 'Enter') return;
						e.preventDefault();
						void submit();
					}}
				/>
			</label>
			<p id="{id}-warning" class="alert alert-warning alert-soft py-2 text-sm">
				{health_name_warning()}
			</p>
			<div class="grid gap-3 sm:grid-cols-2">
				{#if mode === 'new'}
					<label class="flex flex-col gap-1">
						<span class="text-sm">{categoryLabel()}</span>
						<select class="select select-bordered w-full" bind:value={category}>
							{#each Object.entries(CATEGORIES) as [value, label] (value)}
								<option {value}>{label()}</option>
							{/each}
						</select>
					</label>
				{/if}
				<label class="flex flex-col gap-1">
					<span class="text-sm">{health_name_language()}</span>
					<select class="select select-bordered w-full" bind:value={language}>
						{#each Object.entries(LANGUAGES) as [value, label] (value)}
							<option {value} lang={value}>{label}</option>
						{/each}
					</select>
				</label>
			</div>

			{#if mode === 'new' && similar.terms.length > 0 && !taken}
				<div class="flex flex-col gap-1">
					<p class="text-sm font-semibold">{health_similar()}</p>
					<ul class="border-base-300 rounded-box divide-base-300 divide-y border">
						{#each similar.terms.slice(0, 5) as option (option.id)}
							<li>
								<button
									type="button"
									class="hover:bg-base-200 flex min-h-11 w-full cursor-pointer items-center gap-2 px-3 py-2"
									disabled={busy}
									onclick={() => pick(option)}
								>
									{@render summary(option)}
								</button>
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			{#if taken}
				<div class="border-info rounded-box flex flex-col gap-2 border p-3" role="alert">
					<p>{health_exists()}</p>
					<div class="flex items-center gap-2">{@render summary(taken)}</div>
					<button type="button" class="btn btn-sm self-start" onclick={() => pick(taken!)}>
						{health_use_it()}
					</button>
				</div>
			{/if}
			{#if error}
				<p class="text-error text-sm" role="alert">{error}</p>
			{/if}
			<div class="flex flex-wrap justify-end gap-2">
				<button type="button" class="btn btn-sm" disabled={busy} onclick={() => show('pick')}>
					{back()}
				</button>
				<button
					type="button"
					class="btn btn-sm btn-primary"
					disabled={busy || name.trim().length < MIN_QUERY}
					onclick={submit}
				>
					{mode === 'new' ? health_add_term() : health_add_name()}
				</button>
			</div>
		</fieldset>
	{/if}
</div>
