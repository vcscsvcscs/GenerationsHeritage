import { beforeEach, describe, expect, it } from 'vitest';
import { setLanguageTag } from '$lib/paraglide/runtime';
import { byPerson, groupSummary, relationName, type FamilyEntry } from './family';
import { Highlight } from './highlight.svelte';

beforeEach(() => setLanguageTag('en'));

const entry = (id: number, changes: Partial<FamilyEntry> = {}): FamilyEntry => ({
	person: { id },
	up: 2,
	down: 0,
	side: 'maternal',
	certainty: 'diagnosed',
	cause_of_death: false,
	...changes
});

/** By up and down. */
const RELATIVES: [string, string, string][] = [
	['0 0', 'You', 'Te'],
	['1 0', 'Parent', 'Szülő'],
	['2 0', 'Grandparent', 'Nagyszülő'],
	['3 0', 'Great-grandparent', 'Dédszülő'],
	['0 1', 'Child', 'Gyermek'],
	['0 2', 'Grandchild', 'Unoka'],
	['0 3', 'Great-grandchild', 'Dédunoka'],
	['1 1', 'Sibling', 'Testvér'],
	['1 2', 'Niece or nephew', 'Testvér gyermeke'],
	['1 3', 'Great-niece or great-nephew', 'Testvér unokája'],
	['2 1', 'Aunt or uncle', 'Szülő testvére'],
	['3 1', 'Great-aunt or great-uncle', 'Nagyszülő testvére'],
	['2 2', 'Cousin', 'Unokatestvér']
];

describe('relationName', () => {
	it.each([
		['en', 1, 'Distant relative'],
		['hu', 2, 'Távolabbi rokon']
	] as const)('names every degree in %s', (language, column, distant) => {
		setLanguageTag(language);
		const named = new Map(RELATIVES.map((row) => [row[0], row[column]]));
		for (let up = 0; up <= 6; up++) {
			for (let down = 0; down <= 6; down++) {
				expect(relationName(up, down), `${up} ${down}`).toBe(named.get(`${up} ${down}`) ?? distant);
			}
		}
	});
});

describe('byPerson', () => {
	it('lists each person once with all their records, in the order of the server', () => {
		const grouped = byPerson([entry(3, { onset_age: 1 }), entry(2), entry(3, { onset_age: 2 })]);
		expect(grouped.map((records) => records.map((r) => [r.person.id, r.onset_age]))).toEqual([
			[
				[3, 1],
				[3, 2]
			],
			[[2, undefined]]
		]);
	});
});

describe('groupSummary', () => {
	const ME = 1;
	const entries = [
		entry(ME, { up: 0, side: 'own', onset_age: 5 }),
		entry(2, { onset_age: 60 }),
		entry(2, { onset_age: 41 }),
		entry(3),
		entry(4, { side: 'paternal' })
	];

	it('counts distinct relatives without the user', () => {
		expect(groupSummary(entries, ME)).toBe(
			"3 blood relatives, 2 on your mother's side, 1 on your father's side, earliest at age 41"
		);
		setLanguageTag('hu');
		expect(groupSummary(entries, ME)).toBe(
			'3 vér szerinti rokon, 2 anyai ágon, 1 apai ágon, legkorábban 41 évesen'
		);
	});

	it('has a singular and leaves out an unknown age', () => {
		expect(groupSummary([entry(2, { side: 'both' })], ME)).toBe(
			'1 blood relative, 1 on both sides'
		);
		expect(groupSummary([entry(2, { side: 'unknown', onset_age: 0 })], ME)).toBe(
			'1 blood relative, 1 on an unknown side, earliest at age 0'
		);
		expect(groupSummary([entry(2, { side: 'own' })], ME)).toBe(
			'1 blood relative, 1 in your own line'
		);
	});

	it('says when only the user has it', () => {
		expect(groupSummary([entries[0]], ME)).toBe('Only you');
	});
});

describe('Highlight', () => {
	const term = { id: 't', category: 'condition' as const, names: [] };

	it('marks the people of a condition and dims the others until cleared', () => {
		const highlight = new Highlight();
		expect(highlight.of(2)).toBeUndefined();

		highlight.show({ term, entries: [entry(2), entry(2), entry(3)] });
		expect(highlight.unseen).toBe(true);
		expect([...highlight.current!.people]).toEqual([2, 3]);
		expect(highlight.of(2)).toBe('marked');
		expect(highlight.of(4)).toBe('dimmed');

		highlight.clear();
		expect(highlight.current).toBeUndefined();
		expect(highlight.of(2)).toBeUndefined();
	});

	it('starts empty for every login', () => {
		const first = new Highlight();
		first.show({ term, entries: [entry(2)] });
		expect(new Highlight().current).toBeUndefined();
	});
});
