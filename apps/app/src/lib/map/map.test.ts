import { describe, expect, it } from 'vitest';
import type { EventStop } from '$lib/events/model';
import { lifeEvent, participant } from '$lib/events/test-events';
import { kinship, presetIds, toggleGroup } from './familySelection';
import { activeFilters, defaultFilters, filterEvents } from './filters';
import { SHARED_COLOR, eventPoints, greatCircle, personColors, travelLines } from './toGeoJson';

const rel = (Type: string, StartId: number, EndId: number) => ({ Type, StartId, EndId });

describe('family selection', () => {
	// 1 and 2 are married, their children are 3 and 4, 3 has the child 5, and 6 is a parent of 1.
	const kin = kinship([
		rel('Spouse', 1, 2),
		rel('Child', 1, 3),
		rel('Parent', 3, 1),
		rel('parent', 4, 1),
		rel('Child', 2, 3),
		rel('child', 3, 5),
		rel('Parent', 1, 6)
	]);
	const ids = (preset: Parameters<typeof presetIds>[1], person: number) =>
		presetIds(kin, preset, person).sort();

	it('follows relationships in the right direction', () => {
		expect(ids('ancestors', 5)).toEqual([1, 2, 3, 6]);
		expect(ids('descendants', 6)).toEqual([1, 3, 4, 5]);
		expect(ids('ancestors', 6)).toEqual([]);
	});

	it('finds the close family, with siblings that only share a parent', () => {
		expect(ids('close', 1)).toEqual([2, 3, 4, 6]);
		expect(ids('close', 3)).toEqual([1, 2, 4, 5]);
	});

	it('does not loop forever on contradictory data', () => {
		expect(presetIds(kinship([rel('Parent', 1, 2), rel('Parent', 2, 1)]), 'ancestors', 1)).toEqual([
			2
		]);
	});

	it('adds groups and takes complete ones out', () => {
		expect(toggleGroup([1], [2, 3])).toEqual([1, 2, 3]);
		expect(toggleGroup([1, 2, 3], [2, 3])).toEqual([1]);
		expect(toggleGroup([1], [])).toEqual([1]);
	});
});

describe('filterEvents', () => {
	const old = lifeEvent({ id: 'old', from: '1950', type: 'holiday', importance: 'small' });
	const undated = lifeEvent({ id: 'undated', participants: [participant(2)] });
	const found = (people: number[], filters = {}) =>
		filterEvents([old, undated], people, { ...defaultFilters(), ...filters }).map((e) => e.id);

	it('matches any selected person', () => {
		expect(found([1, 2])).toEqual(['old', 'undated']);
		expect(found([2])).toEqual(['undated']);
		expect(found([])).toEqual([]);
	});

	it('filters by type, importance and time', () => {
		expect(found([1, 2], { types: ['holiday'] })).toEqual(['old']);
		expect(found([1, 2], { importances: ['medium'] })).toEqual(['undated']);
		expect(found([1, 2], { from: '1960' })).toEqual(['undated']);
		expect(found([1, 2], { from: '1960', undated: false })).toEqual([]);
	});

	it('counts filters that hide something', () => {
		expect(activeFilters(defaultFilters())).toBe(0);
		expect(activeFilters({ ...defaultFilters(), from: '1950', to: '1960', undated: false })).toBe(
			2
		);
	});
});

describe('map features', () => {
	const stop = (lat: number, lng: number, props: Partial<EventStop> = {}): EventStop => ({
		from: null,
		to: null,
		location: { lat, lng },
		...props
	});
	const lines = (...stops: EventStop[]) =>
		travelLines([lifeEvent({ type: 'travel', stops })]).features;

	it('connects stops and passes over those without a location', () => {
		const found = lines(
			stop(1, 1, { transport: 'bus' }),
			{ from: null, to: null, transport: 'ship' },
			stop(2, 2, { transport: 'car' }),
			stop(3, 3)
		);
		expect(found.map((f) => f.properties.transport)).toEqual(['car', 'unknown']);
		expect(found[0].geometry.coordinates).toEqual([
			[1, 1],
			[2, 2]
		]);
	});

	it('takes the short way over the 180th meridian', () => {
		const [line] = lines(stop(0, 170), stop(0, -170, { transport: 'ship' }));
		expect(line.geometry.coordinates).toEqual([
			[170, 0],
			[190, 0]
		]);
	});

	it('draws flights as unbroken arcs', () => {
		const arc = greatCircle({ lat: 35.7, lng: 139.7 }, { lat: 37.8, lng: -122.4 });
		expect(arc).toHaveLength(65);
		expect(arc.at(-1)).toEqual([expect.closeTo(237.6), 37.8]);
		expect(Math.max(...arc.map(([, lat]) => lat))).toBeGreaterThan(45);
		arc.slice(1).forEach(([lng], i) => expect(Math.abs(lng - arc[i][0])).toBeLessThan(10));
	});

	it('does not break on places opposite each other', () => {
		expect(
			greatCircle({ lat: 0, lng: 0 }, { lat: 0, lng: 180 }).flat().every(Number.isFinite)
		).toBe(true);
	});

	it('marks events, stops, and what is shared by selected people', () => {
		const colors = personColors([1, 2]);
		const alone = lifeEvent({ location: { lat: 1, lng: 2 }, importance: 'very_important' });
		const shared = lifeEvent({
			id: 's',
			type: 'travel',
			participants: [participant(1), participant(2)],
			stops: [{ from: null, to: null }, stop(5, 6, { type: 'holiday' })]
		});
		const [a, b] = eventPoints([alone, shared], colors).features;
		expect(a.geometry.coordinates).toEqual([2, 1]);
		expect(a.properties).toMatchObject({ stop: -1, color: colors.get(1), size: 18 });
		expect(b.properties).toMatchObject({ stop: 1, color: SHARED_COLOR, type: 'holiday' });
	});
});
