<script lang="ts">
	import { onDestroy } from 'svelte';
	import { mdiCrosshairsGps, mdiMapMarkerPlus } from '@mdi/js';
	import Icon from '$lib/Icon.svelte';
	import PointPicker from '$lib/map/PointPicker.svelte';
	import {
		coordinates_invalid,
		hide_map,
		latitude,
		location as locationLabel,
		location_description,
		location_unavailable,
		longitude,
		pick_on_map,
		remove_location,
		use_my_location
	} from '$lib/paraglide/messages';
	import type { EventLocation } from './model';

	let {
		value,
		onChange,
		onValid = () => {}
	}: {
		value: EventLocation | null;
		onChange: (value: EventLocation | null) => void;
		/** Told whether what was typed can be used. */
		onValid?: (valid: boolean) => void;
	} = $props();

	let showMap = $state(false);
	let locating = $state(false);
	let error: string | null = $state(null);
	/** What was typed, kept while only one of the numbers is there. */
	let typed = $state({ lat: '', lng: '' });

	$effect(() => {
		if (value) typed = { lat: String(value.lat), lng: String(value.lng) };
	});

	const place = (point: { lat: number; lng: number }) => {
		error = null;
		onValid(true);
		onChange({ ...point, description: value?.description });
	};

	// What was typed is gone with this input, so it cannot keep the rest from being saved.
	let gone = false;
	onDestroy(() => {
		gone = true;
		onValid(true);
	});

	function type(key: 'lat' | 'lng', text: string) {
		typed[key] = text;
		const empty = typed.lat === '' && typed.lng === '';
		const [lat, lng] = [Number(typed.lat), Number(typed.lng)];
		const valid =
			typed.lat !== '' && typed.lng !== '' && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
		if (valid) return place({ lat, lng });
		error = empty ? null : coordinates_invalid();
		onValid(empty);
		if (empty) onChange(null);
	}

	function clear() {
		typed = { lat: '', lng: '' };
		error = null;
		onValid(true);
		onChange(null);
	}

	function locate() {
		if (!navigator.geolocation) {
			error = location_unavailable();
			return;
		}
		locating = true;
		navigator.geolocation.getCurrentPosition(
			({ coords }) => {
				if (gone) return;
				locating = false;
				place({
					lat: Number(coords.latitude.toFixed(6)),
					lng: Number(coords.longitude.toFixed(6))
				});
			},
			() => {
				locating = false;
				error = location_unavailable();
			},
			{ timeout: 10_000 }
		);
	}
</script>

<fieldset class="flex min-w-0 flex-col gap-2">
	<legend class="mb-1 text-sm">{locationLabel()}</legend>
	<div class="flex flex-wrap gap-2">
		<button type="button" class="btn btn-sm" onclick={() => (showMap = !showMap)}>
			<Icon path={mdiMapMarkerPlus} />
			{showMap ? hide_map() : pick_on_map()}
		</button>
		<button type="button" class="btn btn-sm" onclick={locate} disabled={locating}>
			{#if locating}
				<span class="loading loading-spinner loading-xs"></span>
			{:else}
				<Icon path={mdiCrosshairsGps} />
			{/if}
			{use_my_location()}
		</button>
		{#if value}
			<button type="button" class="btn btn-ghost btn-sm text-error" onclick={clear}>
				{remove_location()}
			</button>
		{/if}
	</div>
	{#if showMap}
		<PointPicker {value} onChange={place} />
	{/if}
	<div class="grid grid-cols-2 gap-2">
		{#each [['lat', latitude(), 90], ['lng', longitude(), 180]] as const as [key, label, limit] (key)}
			<input
				type="number"
				inputmode="text"
				step="any"
				min={-limit}
				max={limit}
				class="input input-bordered w-full"
				aria-label={label}
				placeholder={label}
				value={typed[key]}
				onchange={(e) => type(key, e.currentTarget.value)}
			/>
		{/each}
	</div>
	{#if error}
		<p class="text-error text-sm" role="alert">{error}</p>
	{/if}
	{#if value}
		<input
			class="input input-bordered w-full"
			maxlength="500"
			aria-label={location_description()}
			placeholder={location_description()}
			value={value.description ?? ''}
			oninput={(e) => onChange({ ...value!, description: e.currentTarget.value })}
		/>
	{/if}
</fieldset>
