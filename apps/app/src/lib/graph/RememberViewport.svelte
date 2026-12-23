<script lang="ts">
	import { onDestroy } from 'svelte';
	import { useSvelteFlow, type Viewport } from '@xyflow/svelte';

	/** Goes inside the flow. Its own move event leaves out the zoom buttons. */
	let { onLeave }: { onLeave: (viewport: Viewport) => void } = $props();

	const { getViewport } = useSvelteFlow();
	onDestroy(() => onLeave({ ...getViewport() }));
</script>
