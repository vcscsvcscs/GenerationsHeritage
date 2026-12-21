<script lang="ts">
	import { remove_item } from '$lib/paraglide/messages';

	let {
		items,
		editorMode = false,
		ordered = false,
		addLabel,
		onChange
	}: {
		items: string[];
		editorMode?: boolean;
		/** Render as a numbered list (steps) instead of bullets. */
		ordered?: boolean;
		addLabel: string;
		onChange: (items: string[]) => void;
	} = $props();

	function update(index: number, value: string) {
		onChange(items.map((item, i) => (i === index ? value : item)));
	}
</script>

{#if editorMode}
	<div class="flex flex-col gap-2">
		{#each items as item, index (index)}
			<div class="flex items-start gap-2">
				{#if ordered}<span class="pt-1 text-sm font-bold">{index + 1}.</span>{/if}
				{#if ordered}
					<textarea
						class="textarea textarea-bordered textarea-sm w-full"
						value={item}
						oninput={(e) => update(index, e.currentTarget.value)}
					></textarea>
				{:else}
					<input
						type="text"
						class="input input-bordered input-sm w-full"
						value={item}
						oninput={(e) => update(index, e.currentTarget.value)}
					/>
				{/if}
				<button
					class="btn btn-circle btn-error btn-xs"
					aria-label={remove_item()}
					onclick={() => onChange(items.filter((_, i) => i !== index))}>✕</button
				>
			</div>
		{/each}
		<button class="btn btn-soft btn-xs self-start" onclick={() => onChange([...items, ''])}>
			+ {addLabel}
		</button>
	</div>
{:else if ordered}
	<ol class="list-inside list-decimal space-y-1 text-sm text-gray-700">
		{#each items as item}<li>{item}</li>{/each}
	</ol>
{:else}
	<ul class="list-inside list-disc space-y-1 text-sm text-gray-700">
		{#each items as item}<li>{item}</li>{/each}
	</ul>
{/if}
