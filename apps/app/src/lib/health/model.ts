import { earliest, type PartialDate } from '$lib/events/dates';
import {
	health_category_allergy,
	health_category_cancer,
	health_category_condition,
	health_category_infection,
	health_category_medication,
	health_category_mental_health,
	health_certainty_diagnosed,
	health_certainty_family_says,
	health_visibility_close,
	health_visibility_close_note,
	health_visibility_family,
	health_visibility_family_note,
	health_visibility_private,
	health_visibility_private_managed_note,
	health_visibility_private_note
} from '$lib/paraglide/messages';
import type {
	ConditionCategory,
	ConditionName,
	ConditionTerm,
	HealthRecord,
	HealthRecordChanges,
	HealthRecordInput,
	Visibility
} from './api';

/** In the order they are listed. */
export const CATEGORIES: Record<ConditionCategory, () => string> = {
	condition: health_category_condition,
	cancer: health_category_cancer,
	allergy: health_category_allergy,
	mental_health: health_category_mental_health,
	infection: health_category_infection,
	medication: health_category_medication
};

export const CERTAINTIES: Record<HealthRecord['certainty'], () => string> = {
	diagnosed: health_certainty_diagnosed,
	family_says: health_certainty_family_says
};

export const VISIBILITIES: Record<
	Visibility,
	{ label: () => string; note: (own: boolean) => string }
> = {
	private: {
		label: health_visibility_private,
		note: (own) =>
			own ? health_visibility_private_note() : health_visibility_private_managed_note()
	},
	close: { label: health_visibility_close, note: () => health_visibility_close_note() },
	family: { label: health_visibility_family, note: () => health_visibility_family_note() }
};

/** The name in the language of the app, or else any. */
export const termName = (term: ConditionTerm, language: string): string =>
	(term.names.find((name) => name.language === language) ?? term.names[0])?.name ?? '';

export const otherNames = (term: ConditionTerm, language: string): string[] => {
	const shown = termName(term, language);
	return term.names.map(({ name }) => name).filter((name) => name !== shown);
};

/** The language a new name starts with: that of the app, unless the term has a name in it already. */
export const presetLanguage = (
	app: ConditionName['language'],
	term?: ConditionTerm | null
): ConditionName['language'] =>
	term?.names.some((name) => name.language === app) ? (app === 'hu' ? 'en' : 'hu') : app;

export function groupByCategory(records: HealthRecord[], language: string) {
	return (Object.keys(CATEGORIES) as ConditionCategory[])
		.map((category) => ({
			category,
			records: records
				.filter((record) => record.term.category === category)
				.sort((a, b) =>
					termName(a.term, language).localeCompare(termName(b.term, language), language)
				)
		}))
		.filter((group) => group.records.length > 0);
}

export type RecordDraft = {
	term: ConditionTerm | null;
	/** As typed. */
	age: string;
	date: PartialDate | null;
	certainty: HealthRecord['certainty'];
	causeOfDeath: boolean;
	visibility: Visibility;
	note: string;
	eventId: string;
};

export const recordDraft = (record?: HealthRecord): RecordDraft => ({
	term: record?.term ?? null,
	age: record?.onset_age?.toString() ?? '',
	date: record?.date ?? null,
	certainty: record?.certainty ?? 'diagnosed',
	causeOfDeath: record?.cause_of_death ?? false,
	visibility: record?.visibility ?? 'private',
	note: record?.note ?? '',
	eventId: record?.event_id ?? ''
});

export const isAge = (text: string): boolean =>
	text === '' || (/^\d{1,3}$/.test(text) && Number(text) <= 130);

export const isFuture = (date: PartialDate | null, today = new Date()): boolean => {
	const local = new Date(today.getTime() - today.getTimezoneOffset() * 60_000);
	return date !== null && earliest(date) > local.toISOString().slice(0, 10);
};

/** Needs a term. */
export const draftInput = (draft: RecordDraft): HealthRecordInput => ({
	term_id: draft.term!.id,
	onset_age: draft.age === '' ? null : Number(draft.age),
	date: draft.date,
	certainty: draft.certainty,
	cause_of_death: draft.causeOfDeath,
	visibility: draft.visibility,
	note: draft.note.trim() || null,
	event_id: draft.eventId || null
});

/** Only what differs, so that saving does not undo what others changed. */
export const changesBetween = (
	before: HealthRecordInput,
	after: HealthRecordInput
): HealthRecordChanges =>
	Object.fromEntries(
		Object.entries(after).filter(
			([field, value]) => before[field as keyof HealthRecordInput] !== value
		)
	);
