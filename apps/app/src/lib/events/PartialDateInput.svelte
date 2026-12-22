<script lang="ts">
	import { day, month, year, year_invalid } from '$lib/paraglide/messages';
	import { languageTag } from '$lib/paraglide/runtime';
	import { daysInMonth, isYear, joinDate, splitDate, type PartialDate } from './dates';

	let {
		value,
		label,
		onChange
	}: {
		value: PartialDate | null;
		label: string;
		onChange: (value: PartialDate | null) => void;
	} = $props();

	const parts = $derived(splitDate(value));
	const twoDigits = (n: number) => String(n).padStart(2, '0');
	const monthName = (index: number) =>
		new Intl.DateTimeFormat(languageTag(), { month: 'long', timeZone: 'UTC' }).format(
			Date.UTC(2000, index, 1)
		);

	/** 1 to `length`, the way they are written in a date. */
	const numbers = (length: number) => Array.from({ length }, (_, index) => twoDigits(index + 1));
	const days = $derived(numbers(parts.month ? daysInMonth(parts.year, parts.month) : 0));

	let invalidYear = $state(false);

	const set = (changes: Partial<typeof parts>) => onChange(joinDate({ ...parts, ...changes }));

	function setYear(input: HTMLInputElement) {
		// The browser gives an empty value for text it cannot read as a number.
		invalidYear = input.validity.badInput || (input.value !== '' && !isYear(input.value));
		if (!invalidYear) set({ year: input.value });
	}
</script>

<fieldset class="min-w-0">
	<legend class="mb-1 text-sm">{label}</legend>
	<div class="join w-full">
		<input
			type="number"
			inputmode="numeric"
			min="1"
			max="9999"
			class="input input-bordered join-item w-20 min-w-0"
			aria-label="{label}: {year()}"
			placeholder={year()}
			value={parts.year ? Number(parts.year) : ''}
			aria-invalid={invalidYear}
			onchange={(e) => setYear(e.currentTarget)}
		/>
		<select
			class="select select-bordered join-item min-w-0 flex-1"
			aria-label="{label}: {month()}"
			value={parts.month}
			disabled={!parts.year}
			onchange={(e) =>
				set({ month: e.currentTarget.value, ...(e.currentTarget.value ? {} : { day: '' }) })}
		>
			<option value="">{month()}</option>
			{#each numbers(12) as number, index (number)}
				<option value={number}>{monthName(index)}</option>
			{/each}
		</select>
		<select
			class="select select-bordered join-item w-20 min-w-0"
			aria-label="{label}: {day()}"
			value={parts.day}
			disabled={!parts.month}
			onchange={(e) => set({ day: e.currentTarget.value })}
		>
			<option value="">{day()}</option>
			{#each days as number (number)}
				<option value={number}>{Number(number)}</option>
			{/each}
		</select>
	</div>
	{#if invalidYear}
		<p class="text-error text-sm" role="alert">{year_invalid()}</p>
	{/if}
</fieldset>
