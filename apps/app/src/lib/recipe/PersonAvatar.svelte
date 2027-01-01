<script lang="ts">
	import { initials } from '$lib/name';

	let {
		person,
		size = 'h-5 w-5 text-[10px]'
	}: {
		person:
			| {
					first_name?: string | null;
					last_name?: string | null;
					profile_picture?: string | null;
			  }
			| null
			| undefined;
		/** Tailwind size and text classes. */
		size?: string;
	} = $props();

	let failedPicture: string | undefined = $state();
	const picture = $derived(person?.profile_picture || undefined);
</script>

{#if picture && picture !== failedPicture}
	<img
		src={picture}
		alt=""
		loading="lazy"
		class="inline-block shrink-0 rounded-full object-cover {size}"
		onerror={() => (failedPicture = picture)}
	/>
{:else}
	<span
		class="bg-base-300 text-base-content/70 inline-flex shrink-0 items-center justify-center rounded-full font-semibold {size}"
		aria-hidden="true">{initials(person)}</span
	>
{/if}
