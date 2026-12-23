<script lang="ts">
	import { onMount } from 'svelte';
	import type { Marker } from 'maplibre-gl';
	import { map_failed, map_privacy, tap_map_hint } from '$lib/paraglide/messages';
	import { createMap, type CreatedMap } from './createMap';

	type Coordinates = { lat: number; lng: number };

	let { value, onChange }: { value: Coordinates | null; onChange: (value: Coordinates) => void } =
		$props();

	let container: HTMLDivElement | undefined = $state();
	let created: CreatedMap | undefined = $state.raw();
	let failed = $state(false);
	let marker: Marker | undefined;

	/** Six decimals are about ten centimetres. */
	const round = ({ lat, lng }: Coordinates) => ({
		lat: Number(lat.toFixed(6)),
		lng: Number(lng.toFixed(6))
	});

	onMount(() => {
		let gone = false;
		createMap(
			container!,
			{
				center: value ? [value.lng, value.lat] : [15, 45],
				zoom: value ? 11 : 2,
				// The page around the map has to stay scrollable on a phone.
				cooperativeGestures: true
			},
			undefined,
			() => (failed = true)
		)
			.then((result) => {
				if (gone) return result.destroy();
				result.map.addControl(new result.maplibre.NavigationControl({ showCompass: false }));
				result.map.on('click', ({ lngLat }) => onChange(round(lngLat.wrap())));
				created = result;
			})
			.catch((error) => {
				console.error('Could not create the map', error);
				failed = true;
			});
		return () => {
			gone = true;
			created?.destroy();
		};
	});

	$effect(() => {
		if (!created || failed) return;
		if (!value) {
			marker?.remove();
			marker = undefined;
			return;
		}
		if (!marker) {
			marker = new created.maplibre.Marker({ draggable: true, color: '#d55e00' });
			marker.setLngLat(value).addTo(created.map);
			marker.on('dragend', () => onChange(round(marker!.getLngLat().wrap())));
		}
		marker.setLngLat(value);
		if (!created.map.getBounds().contains(value)) {
			created.map.jumpTo({ center: value, zoom: Math.max(created.map.getZoom(), 9) });
		}
	});
</script>

{#if failed}
	<div class="alert alert-error alert-soft py-2 text-sm" role="alert">{map_failed()}</div>
{:else}
	<p class="text-sm opacity-70">{tap_map_hint()}</p>
	<div bind:this={container} class="rounded-box h-64 w-full overflow-hidden text-black"></div>
	<p class="text-xs opacity-60">{map_privacy()}</p>
{/if}
