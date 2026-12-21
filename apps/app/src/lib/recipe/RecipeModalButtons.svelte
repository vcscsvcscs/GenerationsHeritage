<script lang="ts">
	import { back, close, delete_recipe, edit, recipe, save } from '$lib/paraglide/messages';

	let {
		editorMode = false,
		canManage = false,
		onClose,
		onToggleEdit,
		onSave,
		onDelete
	}: {
		editorMode?: boolean;
		canManage?: boolean;
		onClose: () => void;
		onToggleEdit: () => void;
		onSave: () => void;
		onDelete: () => void;
	} = $props();
</script>

<div class="flex items-center justify-between p-2">
	<h3 class="text-lg font-bold">{recipe()}</h3>
	<div class="space-x-2">
		{#if canManage}
			<button class="btn btn-secondary btn-sm" onclick={onToggleEdit}>
				{editorMode ? back() : edit()}
			</button>
		{/if}
		{#if editorMode}
			<button class="btn btn-accent btn-sm" onclick={onSave}>{save()}</button>
			<button class="btn btn-outline btn-error btn-sm" onclick={onDelete}>{delete_recipe()}</button>
		{/if}
		<button class="btn btn-error btn-sm" onclick={onClose}>{close()}</button>
	</div>
</div>
