import type { components } from '$lib/api/api.gen';

// Everything that MCP clients get is built here, from lists of allowed fields. A field added to the
// API stays hidden until someone adds it here, and shape.test.ts has to agree.
//
// Left out on purpose: google_id, invite_code, email, phone, address and zip code, limit, religion,
// baptized, ideologies, blood_type, height, weight, skin_colour, and the addresses of files.

type Schemas = components['schemas'];
type Id = { id?: number };
type Named = { first_name?: string | null; middle_name?: string | null; last_name?: string | null };

const isEmpty = (value: unknown) =>
	value === undefined ||
	value === null ||
	value === '' ||
	value === false ||
	(Array.isArray(value) && value.length === 0);

/** Without what is not known, which would only cost the model attention. */
export const known = <T extends object>(fields: T): Partial<T> =>
	Object.fromEntries(Object.entries(fields).filter(([, value]) => !isEmpty(value))) as Partial<T>;

function pick<T extends object, K extends keyof T>(from: T, keys: readonly K[]): Partial<T> {
	return known(Object.fromEntries(keys.map((key) => [key, from[key]]))) as Partial<T>;
}

export const nameOf = (person: Named): string =>
	[person.first_name, person.middle_name, person.last_name].filter(Boolean).join(' ') || '?';

const day = (seconds: number | null | undefined) =>
	seconds ? new Date(seconds * 1000).toISOString().slice(0, 10) : undefined;

/** The files need the login cookie, so a client could not open them. */
const count = (files: unknown[] | null | undefined) => files?.length || undefined;

const reference = (person: (Id & Named) | null | undefined) =>
	person ? known({ id: person.id, name: nameOf(person) }) : undefined;

/** People the user may not see have no id and no name. */
const eventPerson = (person: Schemas['EventPerson'] | undefined) =>
	person?.hidden ? { hidden: true } : reference(person);

export const treePerson = (person: Schemas['OptimizedPersonNode']) =>
	known({ id: person.id, name: nameOf(person), ...pick(person, ['born', 'died']) });

export const linkDetails = (link: Schemas['dbtypeRelationship'] | undefined) =>
	link?.Props ? pick(link.Props, ['lineage', 'from', 'to', 'notes']) : {};

export function profile({ Id, Props = {}, Restricted }: Schemas['Person']) {
	return known({
		id: Id,
		...pick(Props, [
			'first_name',
			'middle_name',
			'last_name',
			'titles',
			'suffixes',
			'extra_names',
			'aliases',
			'biological_sex',
			'born',
			'place_of_birth',
			'died',
			'place_of_death',
			'mothers_first_name',
			'mothers_last_name',
			'occupations',
			'hair_colour',
			'eye_colour',
			'sports',
			'hobbies',
			'interests'
		]),
		languages: Props.languages?.map((language) => pick(language, ['language', 'level'])),
		lives_in: Props.residence
			? [Props.residence.city, Props.residence.country].filter(Boolean).join(', ')
			: undefined,
		notes: Props.notes?.map((note) => pick(note, ['date', 'title', 'note'])),
		photos: count(Props.photos),
		videos: count(Props.videos),
		audios: count(Props.audios),
		only_basic_profile: Restricted
			? 'The user is not close family of this person, so the app does not show them the rest.'
			: undefined
	});
}

/** About a kilometre, as an event may have been at someone's home. */
const roughly = (degrees: number) => Math.round(degrees * 100) / 100;

const place = (location: Schemas['EventLocation'] | undefined) =>
	location &&
	known({
		description: location.description,
		near: `${roughly(location.lat)}, ${roughly(location.lng)}`
	});

export function lifeEvent(event: Schemas['LifeEvent']) {
	return known({
		...pick(event, ['id', 'version', 'type', 'importance', 'from', 'to', 'description']),
		place: place(event.location),
		stops: event.stops?.map((stop) =>
			known({
				...pick(stop, ['type', 'importance', 'from', 'to', 'description', 'transport']),
				place: place(stop.location),
				photos: count(stop.photos)
			})
		),
		people: event.participants.map(({ person, status }) => ({
			...eventPerson(person),
			...(status !== 'accepted' && { invitation: status })
		})),
		comments: event.comment_count || undefined,
		photos: count(event.photos),
		videos: count(event.videos),
		audios: count(event.audios)
	});
}

export const comment = (entry: Schemas['CommentEntry']) =>
	known({
		author: eventPerson(entry.commenter),
		text: entry.message,
		sent: day(entry.sent_at),
		edited: day(entry.edited),
		was_there: entry.was_there
	});

export const recipeComment = ({ comment, commenter }: Schemas['RecipeComment']) =>
	known({
		author: reference(commenter),
		text: comment?.message,
		sent: day(comment?.sent_at),
		edited: day(comment?.edited)
	});

export const recipeSummary = ({ recipe, added_by }: Schemas['CookbookEntry']) =>
	known({
		id: recipe?.Id,
		...pick(recipe?.Props ?? {}, ['name', 'category', 'origin']),
		added_by: reference(added_by)
	});

export function recipe({ Id, Props = {} }: Schemas['Recipe']) {
	return known({
		id: Id,
		...pick(Props, [
			'name',
			'category',
			'origin',
			'first_recorded',
			'description',
			'ingredients',
			'instructions',
			'notes'
		]),
		others_said: Props.others_said?.map((other) => pick(other, ['id', 'name', 'said'])),
		photos: count(Props.photos)
	});
}

export const recipeVariation = (entry: Schemas['RecipeVariation']) =>
	known({
		id: entry.variation?.Id,
		name: entry.variation?.Props?.name,
		what_is_different: entry.variation_relationship?.notes,
		added_by: reference(entry.creator)
	});
