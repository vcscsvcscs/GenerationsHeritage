<script lang="ts">
	import { add, remove } from '$lib/paraglide/messages';
	import { addToList } from '../fields';

	let {
		items,
		label,
		describedby,
		onChange
	}: {
		items: string[];
		label: string;
		describedby?: string;
		onChange: (items: string[]) => void;
	} = $props();

	let text = $state('');

	/** Also runs when the input loses the focus, so that saving does not lose what was typed. */
	function commit() {
		const added = addToList(items, text);
		text = '';
		if (added !== items) onChange(added);
	}
</script>

{#if items.length > 0}
	<ul class="mb-2 flex flex-wrap gap-2">
		{#each items as item, index (index)}
			<li class="badge badge-soft badge-primary h-auto max-w-full gap-1 py-1">
				<span class="min-w-0 break-words">{item}</span>
				<button
					type="button"
					class="cursor-pointer px-1"
					aria-label="{remove()}: {item}"
					onclick={() => onChange(items.filter((_, other) => other !== index))}
				>
					&#10005;
				</button>
			</li>
		{/each}
	</ul>
{/if}
<div class="join w-full">
	<input
		type="text"
		class="input input-bordered input-sm join-item w-full"
		aria-label={label}
		aria-describedby={describedby}
		bind:value={text}
		onblur={commit}
		onkeydown={(e) => {
			// Enter also ends the composition of a character in some input methods.
			if (e.key !== 'Enter' || e.isComposing) return;
			e.preventDefault();
			commit();
		}}
	/>
	<button type="button" class="btn btn-sm join-item" onclick={commit}>{add()}</button>
</div>
