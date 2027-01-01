import { languageTag } from '$lib/paraglide/runtime';

export type NamedPerson = {
	first_name?: string | null;
	middle_name?: string | null;
	last_name?: string | null;
};

/** The known names in the order of the current language: Hungarian puts the family name first. */
export function nameParts(person: NamedPerson | null | undefined): string[] {
	const given = [person?.first_name, person?.middle_name];
	const ordered =
		languageTag() === 'hu' ? [person?.last_name, ...given] : [...given, person?.last_name];
	return ordered.flatMap((name) => name?.trim() || []);
}

/** Without the middle name, which only the family tree shows. */
export const personName = (person: NamedPerson | null | undefined): string =>
	nameParts({ first_name: person?.first_name, last_name: person?.last_name }).join(' ') || '?';

export const initials = (person: NamedPerson | null | undefined): string =>
	nameParts({ first_name: person?.first_name, last_name: person?.last_name })
		.map((name) => name.charAt(0).toUpperCase())
		.join('') || '?';
