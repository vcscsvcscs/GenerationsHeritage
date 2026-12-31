<script lang="ts">
	import { tick } from 'svelte';
	import { mdiArrowDown, mdiArrowUp, mdiClose, mdiPlus } from '@mdi/js';
	import Icon from '$lib/Icon.svelte';
	import {
		add_ingredient,
		add_step,
		category,
		description,
		ingredients,
		ingredients_hint,
		instructions,
		move_down,
		move_up,
		notes,
		origin,
		recipe_category_hint,
		recipe_name,
		recipe_origin_hint,
		remove,
		step_number
	} from '$lib/paraglide/messages';
	import { insertItems, moveItem, splitList } from './library';
	import type { RecipeDraft } from './model';

	let {
		draft = $bindable(),
		categories = []
	}: {
		draft: RecipeDraft;
		/** Offered while typing, so that the same category is not written in different ways. */
		categories?: string[];
	} = $props();

	type List = 'ingredients' | 'instructions';
	const uid = $props.id();

	async function focusRow(list: List, index: number) {
		await tick();
		document.getElementById(`${uid}-${list}-${index}`)?.focus();
	}

	function addRow(list: List, after = draft[list].length - 1) {
		draft[list] = [...draft[list].slice(0, after + 1), '', ...draft[list].slice(after + 1)];
		void focusRow(list, after + 1);
	}

	function removeRow(list: List, index: number) {
		draft[list] = draft[list].filter((_, i) => i !== index);
	}

	function pasteList(event: ClipboardEvent, list: List, index: number) {
		const items = splitList(event.clipboardData?.getData('text/plain') ?? '');
		if (items.length < 2) return;
		event.preventDefault();
		const last = index + items.length - (draft[list][index].trim() ? 0 : 1);
		draft[list] = insertItems(draft[list], index, items);
		void focusRow(list, last);
	}
</script>

<div class="flex flex-col gap-5">
	<div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
		<div class="fieldset py-0 sm:col-span-2">
			<label class="label" for="{uid}-name">{recipe_name()} *</label>
			<input
				id="{uid}-name"
				type="text"
				class="input w-full"
				required
				maxlength="200"
				bind:value={draft.name}
			/>
		</div>
		<div class="fieldset py-0">
			<label class="label" for="{uid}-category">{category()}</label>
			<input
				id="{uid}-category"
				type="text"
				class="input w-full"
				list="{uid}-categories"
				placeholder={recipe_category_hint()}
				bind:value={draft.category}
			/>
			<datalist id="{uid}-categories">
				{#each categories as name (name)}<option value={name}></option>{/each}
			</datalist>
		</div>
		<div class="fieldset py-0">
			<label class="label" for="{uid}-origin">{origin()}</label>
			<input
				id="{uid}-origin"
				type="text"
				class="input w-full"
				placeholder={recipe_origin_hint()}
				bind:value={draft.origin}
			/>
		</div>
		<div class="fieldset py-0 sm:col-span-2">
			<label class="label" for="{uid}-description">{description()}</label>
			<textarea
				id="{uid}-description"
				class="textarea w-full"
				rows="2"
				bind:value={draft.description}
			></textarea>
		</div>
	</div>

	<fieldset class="flex flex-col gap-2">
		<legend class="font-semibold">{ingredients()}</legend>
		<p class="text-base-content/70 text-sm">{ingredients_hint()}</p>
		{#each draft.ingredients as _, i}
			<div class="flex items-center gap-1">
				<input
					id="{uid}-ingredients-{i}"
					type="text"
					class="input min-w-0 flex-1"
					aria-label="{ingredients()} {i + 1}"
					bind:value={draft.ingredients[i]}
					onpaste={(event) => pasteList(event, 'ingredients', i)}
					onkeydown={(event) => {
						if (event.key !== 'Enter' || event.isComposing) return;
						event.preventDefault();
						addRow('ingredients', i);
					}}
				/>
				<button
					type="button"
					class="btn btn-ghost btn-square"
					aria-label="{remove()}: {draft.ingredients[i] || i + 1}"
					onclick={() => removeRow('ingredients', i)}
				>
					<Icon path={mdiClose} />
				</button>
			</div>
		{/each}
		<button type="button" class="btn btn-sm self-start" onclick={() => addRow('ingredients')}>
			<Icon path={mdiPlus} />
			{add_ingredient()}
		</button>
	</fieldset>

	<fieldset class="flex flex-col gap-2">
		<legend class="mb-2 font-semibold">{instructions()}</legend>
		{#each draft.instructions as __, i}
			<div class="flex items-start gap-1">
				<span class="text-base-content/70 w-6 pt-2 text-sm font-semibold tabular-nums"
					>{i + 1}.</span
				>
				<textarea
					id="{uid}-instructions-{i}"
					class="textarea min-w-0 flex-1"
					rows="2"
					aria-label={step_number({ number: i + 1 })}
					bind:value={draft.instructions[i]}
					onpaste={(event) => pasteList(event, 'instructions', i)}
				></textarea>
				<div class="flex flex-col sm:flex-row">
					<button
						type="button"
						class="btn btn-ghost btn-sm btn-square"
						aria-label="{move_up()}: {step_number({ number: i + 1 })}"
						disabled={i === 0}
						onclick={() => (draft.instructions = moveItem(draft.instructions, i, i - 1))}
					>
						<Icon path={mdiArrowUp} />
					</button>
					<button
						type="button"
						class="btn btn-ghost btn-sm btn-square"
						aria-label="{move_down()}: {step_number({ number: i + 1 })}"
						disabled={i === draft.instructions.length - 1}
						onclick={() => (draft.instructions = moveItem(draft.instructions, i, i + 1))}
					>
						<Icon path={mdiArrowDown} />
					</button>
					<button
						type="button"
						class="btn btn-ghost btn-sm btn-square"
						aria-label="{remove()}: {step_number({ number: i + 1 })}"
						onclick={() => removeRow('instructions', i)}
					>
						<Icon path={mdiClose} />
					</button>
				</div>
			</div>
		{/each}
		<button type="button" class="btn btn-sm self-start" onclick={() => addRow('instructions')}>
			<Icon path={mdiPlus} />
			{add_step()}
		</button>
	</fieldset>

	<div class="fieldset py-0">
		<label class="label" for="{uid}-notes">{notes()}</label>
		<textarea id="{uid}-notes" class="textarea w-full" rows="2" bind:value={draft.notes}></textarea>
	</div>
</div>
