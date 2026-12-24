import { describe, expect, it } from 'vitest';
import type { ConditionTerm, HealthRecord } from './api';
import {
	changesBetween,
	draftInput,
	groupByCategory,
	isAge,
	isFuture,
	presetLanguage,
	recordDraft,
	termName
} from './model';

const asthma: ConditionTerm = {
	id: 't1',
	category: 'condition',
	names: [
		{ name: 'Asthma', language: 'en' },
		{ name: 'Asztma', language: 'hu' }
	]
};
const pollen: ConditionTerm = {
	id: 't2',
	category: 'allergy',
	names: [{ name: 'Pollen', language: 'en' }]
};
const record = (id: string, term: ConditionTerm): HealthRecord => ({
	id,
	term,
	certainty: 'diagnosed',
	cause_of_death: false,
	visibility: 'close',
	version: 1,
	updated_at: 0
});

describe('health records', () => {
	it('shows the name in the language of the app, else any', () => {
		expect(termName(asthma, 'hu')).toBe('Asztma');
		expect(termName(pollen, 'hu')).toBe('Pollen');
	});

	it('groups them in the order of the categories', () => {
		const groups = groupByCategory([record('a', pollen), record('b', asthma)], 'en');
		expect(groups.map((g) => g.category)).toEqual(['condition', 'allergy']);
	});

	it('presets the language of a new name', () => {
		expect(presetLanguage('hu')).toBe('hu');
		expect(presetLanguage('en', null)).toBe('en');
		expect(presetLanguage('hu', pollen)).toBe('hu');
		expect(presetLanguage('en', pollen)).toBe('hu');
		expect(presetLanguage('hu', asthma)).toBe('en');
	});

	it('is private unless chosen otherwise', () => {
		expect(recordDraft().visibility).toBe('private');
	});

	it('sends only what was changed, and null for what was cleared', () => {
		const before = { ...recordDraft(record('a', asthma)), age: '12', note: 'x' };
		const after = { ...before, age: '', note: '  ', visibility: 'private' as const };
		expect(changesBetween(draftInput(before), draftInput(after))).toEqual({
			onset_age: null,
			note: null,
			visibility: 'private'
		});
	});

	it('checks the age and the date', () => {
		expect(['', '0', '130'].every(isAge)).toBe(true);
		expect(['131', '-1', '4.5', 'a'].some(isAge)).toBe(false);
		const today = new Date('2026-12-24T12:00:00Z');
		expect(isFuture('2026', today)).toBe(false);
		expect(isFuture('2027', today)).toBe(true);
		expect(isFuture(null, today)).toBe(false);
	});
});
