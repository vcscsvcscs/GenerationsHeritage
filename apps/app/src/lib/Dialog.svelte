<script lang="ts">
	import type { Snippet } from 'svelte';
	import { close as closeLabel } from '$lib/paraglide/messages';

	let {
		title,
		onClose,
		children,
		actions,
		wide = false
	}: {
		title: string;
		onClose: () => void;
		children: Snippet;
		/** Buttons that stay visible below the content. */
		actions?: Snippet;
		wide?: boolean;
	} = $props();

	const titleId = $props.id();

	/** A native modal dialog keeps the focus inside and gives it back when closed. */
	function modal(dialog: HTMLDialogElement) {
		dialog.showModal();
		return { destroy: () => dialog.close() };
	}
</script>

<dialog
	use:modal
	class="modal modal-bottom sm:modal-middle"
	aria-labelledby={titleId}
	oncancel={(event) => {
		// The owner decides, because there may be unsaved changes.
		event.preventDefault();
		onClose();
	}}
>
	<div class="modal-box flex max-h-[92dvh] flex-col p-0 {wide ? 'sm:max-w-3xl' : 'sm:max-w-xl'}">
		<header class="border-base-300 flex items-center gap-2 border-b px-4 py-3">
			<h3 id={titleId} class="min-w-0 flex-1 truncate text-lg font-bold">{title}</h3>
			<button
				type="button"
				class="btn btn-ghost btn-circle"
				aria-label={closeLabel()}
				onclick={onClose}
			>
				&#10005;
			</button>
		</header>
		<div class="flex flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
			{@render children()}
		</div>
		{#if actions}
			<footer
				class="border-base-300 flex flex-wrap justify-end gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
			>
				{@render actions()}
			</footer>
		{/if}
	</div>
</dialog>
