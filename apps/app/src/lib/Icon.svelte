<script lang="ts">
	let {
		path,
		class: classes = 'h-5 w-5',
		label
	}: {
		/** Svg path in a 24x24 box, as in @mdi/js. */
		path: string;
		class?: string;
		/** Read out by screen readers. Leave it out when there is text next to the icon. */
		label?: string;
	} = $props();
</script>

<svg
	viewBox="0 0 24 24"
	class="shrink-0 fill-current {classes}"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : true}
>
	<path d={path} />
</svg>
