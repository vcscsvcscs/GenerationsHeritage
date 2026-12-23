import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import {
	IMPORTANCES,
	accepted,
	eventTitle,
	type EventLocation,
	type EventType,
	type LifeEvent,
	type Transport
} from '$lib/events/model';

type Position = [number, number];

/** Colours that stay apart for colour blind people (Okabe and Ito). */
const PERSON_COLORS = ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9'];
export const SHARED_COLOR = '#6d28d9';

/** Colours follow the order people were selected in, and repeat when there are many. */
export const personColors = (people: number[]): Map<number, string> =>
	new Map(people.map((id, index) => [id, PERSON_COLORS[index % PERSON_COLORS.length]]));

export type PointProperties = {
	eventId: string;
	/** Position of the stop, or -1 for the event itself. */
	stop: number;
	type: EventType;
	color: string;
	size: number;
	title: string;
};

export type LineProperties = { eventId: string; stop: number; transport: Transport | 'unknown' };

const colorOf = (event: LifeEvent, colors: Map<number, string>): string => {
	const selected = accepted(event).flatMap(({ person }) => colors.get(person.id ?? -1) ?? []);
	return selected.length === 1 ? selected[0] : SHARED_COLOR;
};

export function eventPoints(
	events: LifeEvent[],
	colors: Map<number, string>
): FeatureCollection<Point, PointProperties> {
	const features = events.flatMap((event) => {
		const color = colorOf(event, colors);
		const places = [event, ...(event.stops ?? [])];
		return places.flatMap((place, index): Feature<Point, PointProperties>[] =>
			place.location
				? [
						{
							type: 'Feature',
							geometry: { type: 'Point', coordinates: [place.location.lng, place.location.lat] },
							properties: {
								eventId: event.id,
								stop: index - 1,
								type: place.type ?? event.type,
								color,
								size: IMPORTANCES[place.importance ?? event.importance].size,
								title: eventTitle({
									type: place.type ?? event.type,
									description: place.description || event.description
								})
							}
						}
					]
				: []
		);
	});
	return { type: 'FeatureCollection', features };
}

/** Lines between consecutive stops of travel events. Stops without a location are passed over. */
export function travelLines(events: LifeEvent[]): FeatureCollection<LineString, LineProperties> {
	const features = events.flatMap((event) => {
		const lines: Feature<LineString, LineProperties>[] = [];
		let previous: EventLocation | undefined;
		event.stops?.forEach((stop, index) => {
			if (!stop.location) return;
			if (previous && (previous.lat !== stop.location.lat || previous.lng !== stop.location.lng)) {
				const transport = stop.transport ?? 'unknown';
				lines.push({
					type: 'Feature',
					geometry: { type: 'LineString', coordinates: route(previous, stop.location, transport) },
					properties: { eventId: event.id, stop: index, transport }
				});
			}
			previous = stop.location;
		});
		return lines;
	});
	return { type: 'FeatureCollection', features };
}

/** Longitude of `to` that is closest to `from`, so that lines take the short way over the 180th meridian. */
const unwrap = (from: number, to: number): number => to - 360 * Math.round((to - from) / 360);

function route(from: EventLocation, to: EventLocation, transport: Transport | 'unknown') {
	return transport === 'plane'
		? greatCircle(from, to)
		: [
				[from.lng, from.lat],
				[unwrap(from.lng, to.lng), to.lat]
			];
}

const STEPS = 64;

/** The shortest way over the globe, which looks like an arc on a flat map. */
export function greatCircle(from: EventLocation, to: EventLocation): Position[] {
	const radians = (degrees: number) => (degrees * Math.PI) / 180;
	const vector = ({ lat, lng }: EventLocation) => [
		Math.cos(radians(lat)) * Math.cos(radians(lng)),
		Math.cos(radians(lat)) * Math.sin(radians(lng)),
		Math.sin(radians(lat))
	];
	const [a, b] = [vector(from), vector(to)];
	const angle = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
	const end: Position = [unwrap(from.lng, to.lng), to.lat];
	// On opposite sides of the earth every way is equally short, and there is nothing to interpolate.
	if (Math.sin(angle) < 1e-6) return [[from.lng, from.lat], end];

	const points: Position[] = [[from.lng, from.lat]];
	for (let step = 1; step < STEPS; step++) {
		const share = step / STEPS;
		const [x, y, z] = a.map(
			(value, axis) =>
				(value * Math.sin((1 - share) * angle) + b[axis] * Math.sin(share * angle)) /
				Math.sin(angle)
		);
		const lng = (Math.atan2(y, x) * 180) / Math.PI;
		const lat = (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI;
		points.push([unwrap(points[step - 1][0], lng), lat]);
	}
	points.push([unwrap(points[STEPS - 1][0], to.lng), to.lat]);
	return points;
}
