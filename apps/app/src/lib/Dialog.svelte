<script lang="ts">
	import type { Snippet } from 'svelte';
	import { mdiClose } from '@mdi/js';
	import Icon from '$lib/Icon.svelte';
	import { close as closeLabel } from '$lib/paraglide/messages';

	let {
		title,
		onClose,
		children,
		actions,
		wide = false,
		size = wide ? 'lg' : 'md'
	}: {
		title: string;
		onClose: () => void;
		children: Snippet;
		/** Buttons that stay visible below the content. */
		actions?: Snippet;
		wide?: boolean;
		size?: keyof typeof WIDTHS;
	} = $props();

	const WIDTHS = { md: 'sm:max-w-xl', lg: 'sm:max-w-3xl', xl: 'sm:max-w-5xl' };

	const titleId = $props.id();

	/**
	 * A native modal dialog keeps the focus inside and gives it back when closed. It can only take
	 * the focus if it is visible at once, so daisyUI must not transition its visibility.
	 */
	function modal(dialog: HTMLDialogElement) {
		// Browsers let a repeated Esc or back gesture close it without asking. Then ask anyway.
		const closed = () => {
			dialog.showModal();
			onClose();
		};
		const opener = document.activeElement as HTMLElement | null;
		dialog.showModal();
		dialog.addEventListener('close', closed);
		return {
			destroy: () => {
				dialog.removeEventListener('close', closed);
				dialog.close();
				// Closing does not give the focus back when the dialog is removed with it.
				setTimeout(() => {
					if (document.activeElement === document.body) opener?.focus();
				});
			}
		};
	}
</script>

<dialog
	use:modal
	class="modal modal-bottom sm:modal-middle"
	style:transition-property="translate, transform, opacity"
	aria-labelledby={titleId}
	oncancel={(event) => {
		// A file input inside also sends this when its picker is cancelled.
		if (event.target !== event.currentTarget) return;
		// Then it closes regardless, which `closed` above takes care of.
		if (!event.cancelable) return;
		// The owner decides, because there may be unsaved changes.
		event.preventDefault();
		onClose();
	}}
>
	<div class="modal-box flex max-h-[92dvh] flex-col p-0 {WIDTHS[size]}">
		<header class="border-base-300 flex items-center gap-2 border-b px-4 py-3">
			<h3 id={titleId} class="min-w-0 flex-1 truncate text-lg font-bold">{title}</h3>
			<button
				type="button"
				class="btn btn-ghost btn-sm btn-circle"
				aria-label={closeLabel()}
				onclick={onClose}
			>
				<Icon path={mdiClose} />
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
