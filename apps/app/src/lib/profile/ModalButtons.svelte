<script lang="ts">
	import { back, biography, close, edit, save } from '$lib/paraglide/messages';

	export let editorMode = false;
	/** An upload or save is in flight: navigation and saving are blocked. */
	export let working = false;

	/** The profile is still loading, or could not be loaded. */
	export let readOnly = false;

	export let onClose: () => void;
	export let onToggleEdit: () => void;
	export let onSave: () => void;
</script>

<div class="flex items-center justify-between p-2">
	<h3 class="text-lg font-bold">{biography()}</h3>
	<div class="space-x-2">
		<button class="btn btn-secondary btn-sm" on:click={onToggleEdit} disabled={working || readOnly}>
			{editorMode ? back() : edit()}
		</button>
		{#if editorMode}
			<button class="btn btn-accent btn-sm" on:click={onSave} disabled={working}>
				{save()}
			</button>
		{/if}
		<button class="btn btn-error btn-sm" on:click={onClose} disabled={working}>
			{close()}
		</button>
	</div>
</div>
