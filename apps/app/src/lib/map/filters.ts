import { overlaps, type PartialDate } from '$lib/events/dates';
import {
	EVENT_TYPES,
	IMPORTANCES,
	hasPerson,
	keys,
	type EventType,
	type Importance,
	type LifeEvent
} from '$lib/events/model';

export type Filters = {
	types: EventType[];
	importances: Importance[];
	from: PartialDate | null;
	to: PartialDate | null;
	undated: boolean;
};

export const defaultFilters = (): Filters => ({
	types: keys(EVENT_TYPES),
	importances: keys(IMPORTANCES),
	from: null,
	to: null,
	undated: true
});

const isDated = ({ from, to }: LifeEvent) => !!(from ?? to);

export const filterEvents = (
	events: LifeEvent[],
	people: number[],
	filters: Filters
): LifeEvent[] =>
	events.filter(
		(event) =>
			people.some((id) => hasPerson(event, id)) &&
			filters.types.includes(event.type) &&
			filters.importances.includes(event.importance) &&
			(isDated(event) ? overlaps(event, filters.from, filters.to) : filters.undated)
	);

/** How many of the filters hide something. */
export const activeFilters = (filters: Filters): number =>
	[
		filters.types.length < keys(EVENT_TYPES).length,
		filters.importances.length < keys(IMPORTANCES).length,
		filters.from !== null || filters.to !== null,
		!filters.undated
	].filter(Boolean).length;

export type MapState = { people: number[]; focus: number; filters: Filters };

const KEY = 'map-selection';

/** People are kept out of the url, where they would end up in logs and the browser history. */
export function saveMapState(state: MapState): void {
	try {
		sessionStorage.setItem(KEY, JSON.stringify(state));
	} catch {
		// Private browsing may forbid it. The selection is then lost on reload.
	}
}

/** Restores the saved state, without people who are no longer in the family tree. */
export function loadMapState(userId: number, known: (id: number) => boolean): MapState {
	const initial: MapState = { people: [userId], focus: userId, filters: defaultFilters() };
	try {
		const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as MapState | null;
		// A different user may have logged in since.
		if (!saved || !saved.people.every(known) || !known(saved.focus)) return initial;
		return { ...saved, filters: { ...initial.filters, ...saved.filters } };
	} catch {
		return initial;
	}
}
