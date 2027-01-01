import { afterEach, describe, expect, it } from 'vitest';
import { setLanguageTag, sourceLanguageTag } from '$lib/paraglide/runtime';
import { participantName } from '$lib/events/model';
import { initials, nameParts, personName } from './name';

const anna = { first_name: 'Anna', middle_name: 'Mária', last_name: 'Kovács' };

afterEach(() => setLanguageTag(sourceLanguageTag));

describe('in Hungarian', () => {
	it('puts the family name first', () => {
		setLanguageTag('hu');
		expect(personName(anna)).toBe('Kovács Anna');
		expect(participantName({ ...anna, hidden: false })).toBe('Kovács Anna');
		expect(nameParts(anna)).toEqual(['Kovács', 'Anna', 'Mária']);
		expect(initials(anna)).toBe('KA');
	});
});

describe('in English', () => {
	it('puts the given name first', () => {
		setLanguageTag('en');
		expect(personName(anna)).toBe('Anna Kovács');
		expect(participantName({ ...anna, hidden: false })).toBe('Anna Kovács');
		expect(nameParts(anna)).toEqual(['Anna', 'Mária', 'Kovács']);
		expect(initials(anna)).toBe('AK');
	});
});

describe.each(['hu', 'en'] as const)('in %s', (language) => {
	it('leaves out what is not known', () => {
		setLanguageTag(language);
		expect(personName({ first_name: 'Anna', last_name: null })).toBe('Anna');
		expect(personName({ first_name: '', last_name: 'Kovács' })).toBe('Kovács');
		expect(initials({ first_name: 'anna' })).toBe('A');
	});

	it.each([undefined, null, {}, { first_name: null, last_name: '' }])(
		'falls back to ? for %j',
		(person) => {
			setLanguageTag(language);
			expect(personName(person)).toBe('?');
			expect(initials(person)).toBe('?');
		}
	);
});
