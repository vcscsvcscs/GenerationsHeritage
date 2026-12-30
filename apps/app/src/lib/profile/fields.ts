import type { components } from '$lib/api/api.gen';
import {
	aliases,
	baptized,
	blood_type,
	extra_names,
	eye_colour,
	hair_colour,
	height,
	hobbies,
	ideologies,
	interests,
	occupation_to_display,
	occupations,
	place_of_birth,
	place_of_death,
	religion,
	sensitive_field_hint,
	skin_colour,
	sports,
	suffixes,
	titles,
	weight
} from '$lib/paraglide/messages';

export type Person = components['schemas']['PersonProperties'];
export type Residence = NonNullable<Person['residence']>;
export type Language = NonNullable<Person['languages']>[number];
export type OnChange = <K extends keyof Person>(field: K, value: Person[K]) => void;

/** The properties of a person that hold a `T`. */
type KeysOf<T> = {
	[K in keyof Person]-?: NonNullable<Person[K]> extends T ? K : never;
}[keyof Person];

type Labelled = {
	label: () => string;
	/** Shown under the input. */
	hint?: () => string;
};

export type Field = Labelled &
	(
		| { kind: 'text'; key: KeysOf<string>; suggestions?: (person: Person) => string[] }
		| { kind: 'number'; key: KeysOf<number>; unit: string }
		| { kind: 'list'; key: KeysOf<string[]> }
	);

const BLOOD_TYPES = ['0+', '0-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

/**
 * The details below the header of a profile. They are listed here, and not taken from the person,
 * because a person only has the properties that were filled in already.
 */
export const FIELDS: Field[] = [
	{ kind: 'list', key: 'titles', label: titles },
	{ kind: 'list', key: 'suffixes', label: suffixes },
	{ kind: 'list', key: 'extra_names', label: extra_names },
	{ kind: 'list', key: 'aliases', label: aliases },
	{ kind: 'text', key: 'place_of_birth', label: place_of_birth },
	{ kind: 'text', key: 'place_of_death', label: place_of_death },
	{ kind: 'list', key: 'occupations', label: occupations },
	{
		kind: 'text',
		key: 'occupation_to_display',
		label: occupation_to_display,
		suggestions: (person) => person.occupations ?? []
	},
	{ kind: 'text', key: 'religion', label: religion, hint: sensitive_field_hint },
	{ kind: 'text', key: 'baptized', label: baptized },
	{ kind: 'list', key: 'ideologies', label: ideologies, hint: sensitive_field_hint },
	{ kind: 'text', key: 'blood_type', label: blood_type, suggestions: () => BLOOD_TYPES },
	{ kind: 'number', key: 'height', label: height, unit: 'cm' },
	{ kind: 'number', key: 'weight', label: weight, unit: 'kg' },
	{ kind: 'text', key: 'hair_colour', label: hair_colour },
	{ kind: 'text', key: 'eye_colour', label: eye_colour },
	{ kind: 'text', key: 'skin_colour', label: skin_colour },
	{ kind: 'list', key: 'sports', label: sports },
	{ kind: 'list', key: 'hobbies', label: hobbies },
	{ kind: 'list', key: 'interests', label: interests }
];

const isFilled = (text: string | null | undefined): text is string => !!text?.trim();

/** The db-adapter stores 32 bit floats, so 72.3 comes back as 72.30000305175781. */
export const roundNumber = (value: number): number => Math.round(value * 10) / 10;

/** What a field shows when it is not edited. Empty if there is nothing to show. */
export function fieldText(field: Field, person: Person): string {
	switch (field.kind) {
		case 'text':
			return person[field.key]?.trim() ?? '';
		case 'number': {
			const value = person[field.key];
			return value == null ? '' : `${roundNumber(value)} ${field.unit}`;
		}
		case 'list':
			return (person[field.key] ?? []).filter(isFilled).join(', ');
	}
}

export function residenceText(residence: Person['residence']): string {
	if (!residence) return '';
	const city = [residence.zip_code, residence.city].filter(isFilled).join(' ');
	return [city, residence.address_line_1, residence.address_line_2, residence.country]
		.filter(isFilled)
		.join(', ');
}

export const languagesText = (languages: Person['languages']): string =>
	(languages ?? [])
		.filter(({ language }) => isFilled(language))
		.map(({ language, level }) => (isFilled(level) ? `${language} (${level})` : language))
		.join(', ');

/** The number typed into an input, or null, which removes the stored one. */
export function parseNumber(text: string): number | null {
	const value = Number(text);
	return text.trim() === '' || !Number.isFinite(value) || value <= 0 ? null : value;
}

/** The list with `text` added, or the same list if there is nothing new in it. */
export function addToList(list: string[], text: string): string[] {
	const item = text.trim();
	return item === '' || list.includes(item) ? list : [...list, item];
}

/** Leaves out languages without a name, such as a row that was added but not filled in. */
export function cleanDraft(draft: Person): Person {
	if (!draft.languages) return draft;
	return {
		...draft,
		languages: draft.languages
			.filter(({ language }) => isFilled(language))
			.map(({ language, level }) => ({
				language: language!.trim(),
				level: isFilled(level) ? level.trim() : null
			}))
	};
}
