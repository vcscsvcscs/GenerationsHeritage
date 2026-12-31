<script lang="ts">
	import type { Snippet } from 'svelte';
	import { family_tree, site_intro, welcome } from '$lib/paraglide/messages';
	import logo from './highresolution_icon_no_background_croped.png';

	let { children }: { children: Snippet } = $props();
</script>

<!-- The figure takes what height there is, so that a computer screen does not have to scroll. -->
<main
	class="mx-auto grid min-h-dvh max-w-7xl items-center gap-x-12 px-4 pt-14 pb-6 lg:grid-cols-2 lg:px-8 lg:py-4"
>
	<div class="mx-auto w-full max-w-xl">{@render children()}</div>
	<div class="hidden flex-col items-center gap-4 text-center lg:flex">
		<img
			src={logo}
			alt={family_tree()}
			class="rounded-box max-h-[60dvh] w-auto object-contain p-2"
		/>
		<h2 class="text-4xl font-bold text-balance">{welcome()}</h2>
		<p class="text-base-content/75 max-w-lg text-pretty">{site_intro()}</p>
	</div>
</main>
