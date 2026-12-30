<script lang="ts">
	import { address, address_line_2, city, country, zip_code } from '$lib/paraglide/messages';
	import type { Residence } from '../fields';

	let { residence, onChange }: { residence: Residence; onChange: (residence: Residence) => void } =
		$props();

	const PARTS: [keyof Residence, () => string][] = [
		['country', country],
		['zip_code', zip_code],
		['city', city],
		['address_line_1', address],
		['address_line_2', address_line_2]
	];
</script>

<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
	{#each PARTS as [key, label] (key)}
		<input
			type="text"
			class="input input-bordered input-sm w-full"
			aria-label={label()}
			placeholder={label()}
			value={residence[key] ?? ''}
			oninput={(e) => onChange({ ...residence, [key]: e.currentTarget.value })}
		/>
	{/each}
</div>
