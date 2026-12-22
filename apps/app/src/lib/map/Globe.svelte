<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
	import type { Point, Position } from 'geojson';
	import { map as mapLabel, map_failed, retry } from '$lib/paraglide/messages';
	import { createMap, type CreatedMap } from './createMap';
	import { CLICKABLE, CLUSTERS, POINTS, addLayers, setData, type MapData } from './layers';

	let {
		data,
		onSelect
	}: {
		data: MapData;
		/** Called with the ids of the events at the place that was clicked. */
		onSelect: (eventIds: string[]) => void;
	} = $props();

	/** Finger sized, so that small markers can be hit on a phone. */
	const HIT_RADIUS = 10;
	const SAME_PLACE = 0.0005;

	let container: HTMLDivElement;
	let created: CreatedMap | undefined = $state.raw();
	let ready = false;
	let failed = $state(false);
	let fitted = false;

	/** Moves the map so that all places are visible, unless they are spread around the earth. */
	export function show(coordinates: Position[]): void {
		if (!created || coordinates.length === 0) return;
		const { map, maplibre } = created;
		const bounds = new maplibre.LngLatBounds();
		coordinates.forEach(([lng, lat]) => bounds.extend([lng, lat]));
		if (bounds.getEast() - bounds.getWest() > 150) {
			map.flyTo({ center: [coordinates[0][0], coordinates[0][1]], zoom: 1.5 });
			return;
		}
		map.fitBounds(bounds, { padding: 80, maxZoom: 9 });
	}

	async function click({ point, target: map }: MapMouseEvent) {
		const area: [[number, number], [number, number]] = [
			[point.x - HIT_RADIUS, point.y - HIT_RADIUS],
			[point.x + HIT_RADIUS, point.y + HIT_RADIUS]
		];
		const [cluster] = map.queryRenderedFeatures(area, { layers: [CLUSTERS] });
		if (!cluster) {
			const hits = map.queryRenderedFeatures(area, { layers: CLICKABLE });
			const ids = new Set(hits.map(({ properties }) => String(properties.eventId)));
			if (ids.size > 0) onSelect([...ids]);
			return;
		}

		const source = map.getSource<GeoJSONSource>(POINTS)!;
		const { cluster_id, point_count } = cluster.properties;
		const leaves = await source.getClusterLeaves(cluster_id, point_count, 0);
		const places = leaves.map((leaf) => (leaf.geometry as Point).coordinates);
		const together = places.every((place) =>
			place.every((value, axis) => Math.abs(value - places[0][axis]) < SAME_PLACE)
		);
		if (together) {
			// Zooming in would never take these apart.
			onSelect([...new Set(leaves.map((leaf) => String(leaf.properties?.eventId)))]);
			return;
		}
		const [lng, lat] = (cluster.geometry as Point).coordinates;
		map.easeTo({ center: [lng, lat], zoom: await source.getClusterExpansionZoom(cluster_id) });
	}

	let stop = () => {};

	function start() {
		stop();
		failed = false;
		let gone = false;
		stop = () => {
			gone = true;
			ready = false;
			created?.destroy();
			created = undefined;
		};
		createMap(
			container,
			{ center: [15, 40], zoom: 1.5, attributionControl: { compact: true } },
			(map, scheme) => {
				addLayers(
					map,
					scheme,
					untrack(() => data)
				);
				ready = true;
			},
			() => (failed = true)
		)
			.then((result) => {
				if (gone) return result.destroy();
				const { map, maplibre } = result;
				map.addControl(new maplibre.NavigationControl({ visualizePitch: true }), 'bottom-right');
				map.addControl(new maplibre.GeolocateControl({}), 'bottom-right');
				map.on('click', click);
				const layers = [CLUSTERS, ...CLICKABLE];
				map.on('mousemove', ({ point }) => {
					if (!layers.every((id) => map.getLayer(id))) return;
					const hit = map.queryRenderedFeatures(point, { layers }).length > 0;
					map.getCanvas().style.cursor = hit ? 'pointer' : '';
				});
				created = result;
			})
			.catch((error) => {
				console.error('Could not create the map', error);
				failed = true;
			});
	}

	onMount(() => {
		start();
		return () => stop();
	});

	$effect(() => {
		const current = data;
		if (!created) return;
		if (ready) setData(created.map, current);
		if (!fitted && current.points.features.length > 0) {
			fitted = true;
			show(current.points.features.map((feature) => feature.geometry.coordinates));
		}
	});
</script>

<!-- maplibre makes this focusable and handles the arrow and zoom keys -->
<div
	bind:this={container}
	role="region"
	aria-label={mapLabel()}
	class="h-full w-full text-black"
></div>
{#if failed}
	<div
		class="bg-base-200 absolute inset-0 flex flex-col items-center justify-center gap-3"
		role="alert"
	>
		<p>{map_failed()}</p>
		<button type="button" class="btn btn-primary" onclick={start}>{retry()}</button>
	</div>
{/if}
