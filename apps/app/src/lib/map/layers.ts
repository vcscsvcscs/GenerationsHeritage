import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type { FeatureCollection, LineString, Point } from 'geojson';
import { EVENT_TYPES, TRANSPORTS, keys } from '$lib/events/model';
import type { Scheme } from './createMap';
import type { LineProperties, PointProperties } from './toGeoJson';

export type MapData = {
	points: FeatureCollection<Point, PointProperties>;
	lines: FeatureCollection<LineString, LineProperties>;
};

export const POINTS = 'events';
const LINES = 'travels';
export const CLUSTERS = 'event-clusters';
const IMAGE_SIZE = 48;

/** Every transport mode has a layer of its own, because dashes cannot depend on the data. */
const LINE_LAYERS = [
	...keys(TRANSPORTS).map((mode) => ({ mode: mode as string, ...TRANSPORTS[mode] })),
	{ mode: 'unknown', color: '#868e96', width: 2, dash: [1, 1] }
].map((style) => ({ id: `travel-${style.mode}`, ...style }));

/** The layers that react to a click, next to the clusters. */
export const CLICKABLE = ['event-points', ...LINE_LAYERS.map(({ id }) => id)];

/** Draws an icon in white, on a disc if a background is given. */
function iconImage(path: string, background?: string): ImageData {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = IMAGE_SIZE;
	const context = canvas.getContext('2d')!;
	if (background) {
		context.fillStyle = background;
		context.arc(IMAGE_SIZE / 2, IMAGE_SIZE / 2, IMAGE_SIZE / 2, 0, 2 * Math.PI);
		context.fill();
	}
	const size = background ? IMAGE_SIZE * 0.65 : IMAGE_SIZE;
	context.translate((IMAGE_SIZE - size) / 2, (IMAGE_SIZE - size) / 2);
	context.scale(size / 24, size / 24);
	context.fillStyle = '#ffffff';
	context.fill(new Path2D(path));
	return context.getImageData(0, 0, IMAGE_SIZE, IMAGE_SIZE);
}

/** Adds everything that is drawn on top of the map. Has to be repeated whenever the style changes. */
export function addLayers(map: MapLibreMap, scheme: Scheme, data: MapData): void {
	const outline = scheme === 'dark' ? '#111827' : '#ffffff';
	for (const type of keys(EVENT_TYPES)) {
		map.addImage(`type-${type}`, iconImage(EVENT_TYPES[type].icon), { pixelRatio: 2 });
	}
	for (const mode of keys(TRANSPORTS)) {
		const { icon, color } = TRANSPORTS[mode];
		map.addImage(`transport-${mode}`, iconImage(icon, color), { pixelRatio: 2 });
	}

	map.addSource(LINES, { type: 'geojson', data: data.lines });
	for (const { id, mode, color, width, dash } of LINE_LAYERS) {
		map.addLayer({
			id,
			type: 'line',
			source: LINES,
			filter: ['==', ['get', 'transport'], mode],
			layout: { 'line-join': 'round' },
			paint: {
				'line-color': color,
				'line-width': width,
				...(dash && { 'line-dasharray': dash })
			}
		});
	}
	map.addLayer({
		id: 'travel-icons',
		type: 'symbol',
		source: LINES,
		filter: ['!=', ['get', 'transport'], 'unknown'],
		layout: {
			'symbol-placement': 'line-center',
			'icon-image': ['concat', 'transport-', ['get', 'transport']],
			'icon-rotation-alignment': 'viewport',
			'icon-allow-overlap': true
		}
	});

	map.addSource(POINTS, {
		type: 'geojson',
		data: data.points,
		cluster: true,
		clusterRadius: 36,
		clusterMaxZoom: 14
	});
	map.addLayer({
		id: 'event-points',
		type: 'circle',
		source: POINTS,
		filter: ['!', ['has', 'point_count']],
		paint: {
			'circle-color': ['get', 'color'],
			'circle-radius': ['get', 'size'],
			'circle-stroke-color': outline,
			'circle-stroke-width': 2
		}
	});
	map.addLayer({
		id: 'event-icons',
		type: 'symbol',
		source: POINTS,
		filter: ['!', ['has', 'point_count']],
		layout: {
			'icon-image': ['concat', 'type-', ['get', 'type']],
			'icon-size': ['/', ['get', 'size'], 18],
			'icon-allow-overlap': true,
			'icon-ignore-placement': true
		}
	});
	map.addLayer({
		id: CLUSTERS,
		type: 'circle',
		source: POINTS,
		filter: ['has', 'point_count'],
		paint: {
			'circle-color': '#374151',
			'circle-radius': ['step', ['get', 'point_count'], 17, 10, 21, 50, 26],
			'circle-stroke-color': outline,
			'circle-stroke-width': 2
		}
	});
	map.addLayer({
		id: 'event-cluster-counts',
		type: 'symbol',
		source: POINTS,
		filter: ['has', 'point_count'],
		layout: {
			'text-field': ['get', 'point_count_abbreviated'],
			'text-font': ['Noto Sans Regular'],
			'text-size': 14,
			'text-allow-overlap': true
		},
		paint: { 'text-color': '#ffffff' }
	});
}

export function setData(map: MapLibreMap, data: MapData): void {
	map.getSource<GeoJSONSource>(LINES)?.setData(data.lines);
	map.getSource<GeoJSONSource>(POINTS)?.setData(data.points);
}
