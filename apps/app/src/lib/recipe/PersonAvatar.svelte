<script lang="ts">
	import { initials } from './model';

	let {
		person,
		size = 'h-5 w-5 text-[10px]'
	}: {
		person: { first_name?: string | null; last_name?: string | null } | null | undefined;
		/** Tailwind size and text classes. */
		size?: string;
	} = $props();
</script>

<span
	class="bg-base-300 text-base-content/70 inline-flex items-center justify-center rounded-full font-semibold {size}"
	aria-hidden="true">{initials(person)}</span
>
