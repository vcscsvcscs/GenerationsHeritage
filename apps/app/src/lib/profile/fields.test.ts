import { describe, expect, it } from 'vitest';
import {
	addToList,
	cleanDraft,
	FIELDS,
	fieldText,
	languagesText,
	parseNumber,
	residenceText,
	type Person
} from './fields';

const field = (key: string) => FIELDS.find((candidate) => candidate.key === key)!;

/** Fields with their own editor: the header, the gallery, the notes, the residence and the languages. */
const EDITED_ELSEWHERE = [
	'first_name',
	'middle_name',
	'last_name',
	'mothers_first_name',
	'mothers_last_name',
	'biological_sex',
	'born',
	'died',
	'email',
	'phone',
	'profile_picture',
	'photos',
	'videos',
	'audios',
	'notes',
	'residence',
	'languages'
];
/** Set by the app itself, or without a meaning for the user. */
const NOT_EDITABLE = ['google_id', 'invite_code', 'limit', 'verified'];

describe('FIELDS', () => {
	it('covers every property of a person, so that a new one is not forgotten', async () => {
		const { default: openapi } = await import('../../../../../api/openapi.json');
		const known = [...FIELDS.map(({ key }) => key), ...EDITED_ELSEWHERE, ...NOT_EDITABLE];

		expect(known.toSorted()).toEqual(
			Object.keys(openapi.components.schemas.PersonProperties.properties).toSorted()
		);
	});

	it('has a label for each field', () => {
		for (const { label } of FIELDS) expect(label()).not.toBe('');
	});
});

describe('fieldText', () => {
	it('is empty for what is missing, null or blank', () => {
		for (const person of [{}, { religion: null }, { religion: ' ' }] as Person[]) {
			expect(fieldText(field('religion'), person)).toBe('');
		}
		expect(fieldText(field('hobbies'), { hobbies: [] })).toBe('');
		expect(fieldText(field('height'), { height: null })).toBe('');
	});

	it('shows texts, lists, and numbers with their unit', () => {
		expect(fieldText(field('religion'), { religion: 'buddhista' })).toBe('buddhista');
		expect(fieldText(field('hobbies'), { hobbies: ['sakk', 'festés'] })).toBe('sakk, festés');
		expect(fieldText(field('weight'), { weight: 72.30000305175781 })).toBe('72.3 kg');
	});
});

describe('residenceText', () => {
	it('joins the parts that are filled in', () => {
		expect(residenceText(null)).toBe('');
		expect(residenceText({ city: '', country: '' })).toBe('');
		expect(
			residenceText({
				city: 'Szeged',
				zip_code: '6720',
				address_line_1: 'Fő utca 1.',
				country: 'Magyarország'
			})
		).toBe('6720 Szeged, Fő utca 1., Magyarország');
	});
});

describe('languagesText', () => {
	it('shows the level only if there is one', () => {
		expect(
			languagesText([{ language: 'magyar', level: 'anyanyelvi' }, { language: 'angol' }, {}])
		).toBe('magyar (anyanyelvi), angol');
	});
});

describe('parseNumber', () => {
	it('gives null for what is not a size', () => {
		for (const text of ['', ' ', '0', '-5', 'x']) expect(parseNumber(text)).toBeNull();
		expect(parseNumber('180.5')).toBe(180.5);
	});
});

describe('addToList', () => {
	it('adds trimmed items once', () => {
		expect(addToList(['a'], ' b ')).toEqual(['a', 'b']);
		expect(addToList(['a'], 'a')).toEqual(['a']);
		expect(addToList(['a'], '  ')).toEqual(['a']);
	});
});

describe('cleanDraft', () => {
	it('leaves out languages without a name', () => {
		expect(
			cleanDraft({
				religion: '',
				languages: [
					{ language: ' angol ', level: ' ' },
					{ language: '', level: 'alap' }
				]
			})
		).toEqual({ religion: '', languages: [{ language: 'angol', level: null }] });
	});

	it('does not add languages to a draft without them', () => {
		expect(cleanDraft({ height: null })).toEqual({ height: null });
	});
});
