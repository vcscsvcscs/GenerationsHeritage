<script lang="ts">
	import { add, language, language_level, remove } from '$lib/paraglide/messages';
	import type { Language } from '../fields';

	let { items, onChange }: { items: Language[]; onChange: (items: Language[]) => void } = $props();

	const update = (index: number, changes: Partial<Language>) =>
		onChange(items.map((item, other) => (other === index ? { ...item, ...changes } : item)));
</script>

<div class="flex flex-col gap-2">
	{#each items as item, index (index)}
		<div class="join w-full">
			<input
				type="text"
				class="input input-bordered input-sm join-item w-full"
				aria-label="{language()} {index + 1}"
				placeholder={language()}
				value={item.language ?? ''}
				oninput={(e) => update(index, { language: e.currentTarget.value })}
			/>
			<input
				type="text"
				class="input input-bordered input-sm join-item w-full"
				aria-label="{language_level()} {index + 1}"
				placeholder={language_level()}
				value={item.level ?? ''}
				oninput={(e) => update(index, { level: e.currentTarget.value })}
			/>
			<button
				type="button"
				class="btn btn-sm join-item text-error"
				aria-label="{remove()}: {item.language || index + 1}"
				onclick={() => onChange(items.filter((_, other) => other !== index))}
			>
				&#10005;
			</button>
		</div>
	{/each}
	<button
		type="button"
		class="btn btn-sm self-start"
		onclick={() => onChange([...items, { language: '', level: null }])}
	>
		{add()}
	</button>
</div>
