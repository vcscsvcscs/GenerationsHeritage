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
	profile_group_beliefs,
	profile_group_body,
	profile_group_interests,
	profile_group_names,
	profile_group_places,
	profile_group_work,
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

/** The parts the details are shown in. */
export const GROUPS = {
	names: profile_group_names,
	places: profile_group_places,
	beliefs: profile_group_beliefs,
	work: profile_group_work,
	body: profile_group_body,
	interests: profile_group_interests
};
export type Group = keyof typeof GROUPS;

type Labelled = {
	group: Group;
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
	{ kind: 'list', key: 'titles', group: 'names', label: titles },
	{ kind: 'list', key: 'suffixes', group: 'names', label: suffixes },
	{ kind: 'list', key: 'extra_names', group: 'names', label: extra_names },
	{ kind: 'list', key: 'aliases', group: 'names', label: aliases },
	{ kind: 'text', key: 'place_of_birth', group: 'places', label: place_of_birth },
	{ kind: 'text', key: 'place_of_death', group: 'places', label: place_of_death },
	{ kind: 'list', key: 'occupations', group: 'work', label: occupations },
	{
		kind: 'text',
		key: 'occupation_to_display',
		group: 'work',
		label: occupation_to_display,
		suggestions: (person) => person.occupations ?? []
	},
	{ kind: 'text', key: 'religion', group: 'beliefs', label: religion, hint: sensitive_field_hint },
	{ kind: 'text', key: 'baptized', group: 'beliefs', label: baptized },
	{
		kind: 'list',
		key: 'ideologies',
		group: 'beliefs',
		label: ideologies,
		hint: sensitive_field_hint
	},
	{
		kind: 'text',
		key: 'blood_type',
		group: 'body',
		label: blood_type,
		suggestions: () => BLOOD_TYPES
	},
	{ kind: 'number', key: 'height', group: 'body', label: height, unit: 'cm' },
	{ kind: 'number', key: 'weight', group: 'body', label: weight, unit: 'kg' },
	{ kind: 'text', key: 'hair_colour', group: 'body', label: hair_colour },
	{ kind: 'text', key: 'eye_colour', group: 'body', label: eye_colour },
	{ kind: 'text', key: 'skin_colour', group: 'body', label: skin_colour },
	{ kind: 'list', key: 'sports', group: 'interests', label: sports },
	{ kind: 'list', key: 'hobbies', group: 'interests', label: hobbies },
	{ kind: 'list', key: 'interests', group: 'interests', label: interests }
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
