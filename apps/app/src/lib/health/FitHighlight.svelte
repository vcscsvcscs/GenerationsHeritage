<script lang="ts">
	import { untrack } from 'svelte';
	import { useStore, useSvelteFlow, useViewport } from '@xyflow/svelte';
	import { getApp } from '$lib/app/state.svelte';

	/** Goes inside the flow. */
	const { highlight, family } = getApp();
	const { fitView } = useSvelteFlow();
	const viewport = useViewport();
	// The flow reads its minZoom property only when it is created.
	const store = $derived(useStore());

	/** Far apart people only fit when small. Afterwards zooming must not jump back from there. */
	$effect(() => {
		const minZoom = highlight.current ? 0.15 : Math.min(0.5, viewport.current.zoom);
		untrack(() => store.setMinZoom(minZoom));
	});

	// Only once, so that coming back to the tree keeps where it was left.
	$effect(() => {
		const current = highlight.current;
		if (!current || !highlight.unseen) return;
		highlight.unseen = false;
		const shown = untrack(() => family.people.filter((person) => current.people.has(person.id!)));
		// Fitting nothing would leave the canvas blank.
		if (shown.length === 0) return;
		const nodes = shown.map((person) => ({ id: `person${person.id}` }));
		// Clear of the buttons and the bar at the top.
		const padding = { top: '180px', right: '24px', bottom: '24px', left: '24px' } as const;
		void fitView({ nodes, padding, minZoom: 0.15, maxZoom: 1 });
	});
</script>
