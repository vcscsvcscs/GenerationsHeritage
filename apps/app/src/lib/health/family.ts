import type { components } from '$lib/api/api.gen';
import {
	family_health_blood_many,
	family_health_blood_one,
	family_health_count_both,
	family_health_count_maternal,
	family_health_count_own,
	family_health_count_paternal,
	family_health_count_unknown,
	family_health_earliest,
	family_health_only_you,
	family_relation_aunt_uncle,
	family_relation_child,
	family_relation_cousin,
	family_relation_distant,
	family_relation_grandchild,
	family_relation_grandparent,
	family_relation_great_aunt_uncle,
	family_relation_great_grandchild,
	family_relation_great_grandparent,
	family_relation_great_niece_nephew,
	family_relation_niece_nephew,
	family_relation_parent,
	family_relation_sibling,
	family_relation_you,
	family_side_both,
	family_side_maternal,
	family_side_own,
	family_side_paternal,
	family_side_unknown
} from '$lib/paraglide/messages';

type Schemas = components['schemas'];

export type FamilyGroup = Schemas['FamilyHealthGroup'];
export type FamilyEntry = Schemas['FamilyHealthEntry'];
export type FamilySide = Schemas['FamilySide'];

/** By the generations up to the common ancestor and down from there. */
const RELATIONS: Record<string, () => string> = {
	'0 0': family_relation_you,
	'1 0': family_relation_parent,
	'2 0': family_relation_grandparent,
	'3 0': family_relation_great_grandparent,
	'0 1': family_relation_child,
	'0 2': family_relation_grandchild,
	'0 3': family_relation_great_grandchild,
	'1 1': family_relation_sibling,
	'1 2': family_relation_niece_nephew,
	'1 3': family_relation_great_niece_nephew,
	'2 1': family_relation_aunt_uncle,
	'3 1': family_relation_great_aunt_uncle,
	'2 2': family_relation_cousin
};

export const relationName = (up: number, down: number): string =>
	(RELATIONS[`${up} ${down}`] ?? family_relation_distant)();

export const SIDES: Record<
	FamilySide,
	{ label: () => string; count: (params: { count: number }) => string }
> = {
	maternal: { label: family_side_maternal, count: family_health_count_maternal },
	paternal: { label: family_side_paternal, count: family_health_count_paternal },
	both: { label: family_side_both, count: family_health_count_both },
	own: { label: family_side_own, count: family_health_count_own },
	unknown: { label: family_side_unknown, count: family_health_count_unknown }
};

/** One per person, with all their records, in the order they first appear. */
export function byPerson(entries: FamilyEntry[]): FamilyEntry[][] {
	const people = new Map<number, FamilyEntry[]>();
	for (const entry of entries) {
		people.set(entry.person.id, [...(people.get(entry.person.id) ?? []), entry]);
	}
	return [...people.values()];
}

/** Counts the relatives, not the user themselves. */
export function groupSummary(entries: FamilyEntry[], userId: number): string {
	const relatives = byPerson(entries.filter((entry) => entry.person.id !== userId));
	if (relatives.length === 0) return family_health_only_you();

	const parts = [
		relatives.length === 1
			? family_health_blood_one()
			: family_health_blood_many({ count: relatives.length })
	];
	for (const [side, { count }] of Object.entries(SIDES)) {
		const found = relatives.filter(([entry]) => entry.side === side).length;
		if (found > 0) parts.push(count({ count: found }));
	}
	const ages = relatives.flat().flatMap((entry) => entry.onset_age ?? []);
	if (ages.length > 0) parts.push(family_health_earliest({ age: Math.min(...ages) }));

	return parts.join(', ');
}
