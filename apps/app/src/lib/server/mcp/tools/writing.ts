import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { client } from '$lib/api/client';
import type { components } from '$lib/api/api.gen';
import { userHeader } from '$lib/server/proxy';
import { lifeEvent, nameOf, profile, recipe } from '../shape';
import {
	addWritingTool,
	read,
	refuseReplacingCutTexts,
	ToolError,
	write,
	type Viewer
} from '../tool';
import { asNumber, asUuid, commentTarget, eventDate, eventId, personId, recipeId } from './inputs';

type Schemas = components['schemas'];

const text = (max: number) => z.string().trim().min(1).max(max);
const list = z.array(text(1000)).max(200);
const fullDate = z.iso.date().describe('YYYY-MM-DD');

const eventFields = {
	type: z.enum(['work_study', 'holiday', 'personal', 'travel']),
	importance: z.enum(['very_important', 'important', 'medium', 'small']),
	from: eventDate.describe('YYYY, YYYY-MM or YYYY-MM-DD, only as exact as the user knows.'),
	to: eventDate.describe('The end, if it lasted. YYYY, YYYY-MM or YYYY-MM-DD.'),
	description: text(5000)
};

const place = z
	.object({
		lat: z.number().min(-90).max(90),
		lng: z.number().min(-180).max(180),
		description: text(500).describe('The name of the place.')
	})
	.describe('Only for a place the user named.');

const recipeFields = {
	name: text(200),
	category: text(200).describe('Such as soup or dessert, in the language of the family.'),
	origin: text(500).describe('Where it comes from: a place or a person.'),
	first_recorded: fullDate,
	description: text(5000),
	ingredients: list.describe('One for each item, with its amount.'),
	instructions: list.describe('One for each step.'),
	notes: text(5000)
};

/** Everything of a profile that can be read here, apart from what is counted or a list of records. */
const personFields = {
	first_name: text(200),
	middle_name: text(200),
	last_name: text(200),
	titles: list,
	suffixes: list,
	extra_names: list,
	aliases: list,
	biological_sex: z.enum(['male', 'female', 'intersex', 'unknown', 'other']),
	born: fullDate,
	place_of_birth: text(500),
	died: fullDate,
	place_of_death: text(500),
	mothers_first_name: text(200),
	mothers_last_name: text(200),
	occupations: list,
	sports: list,
	hobbies: list,
	interests: list
};

/** What was there before and is there now, only for the fields that were asked to change. */
function difference(before: object, after: object, changes: object) {
	const only = (from: object) =>
		Object.fromEntries(
			Object.keys(changes).map((key) => [key, (from as Record<string, unknown>)[key] ?? null])
		);
	return { saved: true, before: only(before), after: only(after) };
}

function requireChanges(changes: object): void {
	if (Object.keys(changes).length === 0) throw new ToolError('Say at least one field to change.');
}

export function addWritingTools(server: McpServer, viewer: Viewer): void {
	const { userId } = viewer;
	const header = userHeader(userId);

	addWritingTool(
		server,
		viewer,
		'add_relative',
		{
			title: 'Add relative',
			description:
				'Adds a new person as the parent, child, sibling or spouse of someone in the family tree. Look with find_people first whether they are there already. The full date of birth is needed: if the user only knows the year, ask whether 1 January of it is fine. It makes just this one link: a child gets one parent, and a sibling no parents. Never add the same person again for another link, as the user links people who exist in the app. Add further details with update_person.',
			replaces: false,
			input: z.object({
				relative_of: personId.describe(
					'Who the new person is related to. The id from find_people.'
				),
				relation: z
					.enum(['parent', 'child', 'sibling', 'spouse'])
					.describe('What the new person is to them: "parent" adds a parent of relative_of.'),
				first_name: personFields.first_name,
				last_name: personFields.last_name,
				biological_sex: personFields.biological_sex,
				born: personFields.born,
				mothers_first_name: personFields.mothers_first_name.optional(),
				mothers_last_name: personFields.mothers_last_name.optional(),
				lineage: z
					.enum(['biological', 'adoptive', 'step', 'unknown'])
					.optional()
					.describe('Only for a parent or child. Left out means biological.'),
				from: fullDate.optional().describe('The wedding of a spouse. YYYY-MM-DD.'),
				to: fullDate.optional().describe('The end of a marriage. YYYY-MM-DD.')
			})
		},
		async ({ relative_of, relation, lineage, from, to, ...person }) => {
			const { person: added } = await write(
				'the person to add them to',
				client.POST('/person_and_relationship/{id}', {
					params: { path: { id: relative_of }, header },
					body: {
						type: relation,
						person: {
							...person,
							mothers_first_name: person.mothers_first_name ?? '',
							mothers_last_name: person.mothers_last_name ?? '',
							// As the app does. It is about files, which are only added there.
							limit: 0
						},
						relationship: { lineage, from, to }
					}
				})
			);
			return {
				saved: true,
				id: added?.Id,
				name: nameOf(added?.Props ?? person),
				relation,
				relative_of,
				note: 'Only this one link was made. The user can link them to others in the app. Do not add them again.'
			};
		}
	);

	addWritingTool(
		server,
		viewer,
		'update_person',
		{
			title: 'Update person',
			description:
				'Changes some fields of a profile. Lists such as occupations are replaced as a whole, so read them with get_person first and send all of it. Null empties a field, but not the name of the person or their mother, the sex and the date of birth. Contact details, notes and other fields that are not listed can only be changed in the app.',
			replaces: true,
			input: z.object({
				person_id: personId,
				changes: z.strictObject({
					...nullable(personFields),
					// Everyone has these, so the db-adapter does not empty them.
					first_name: personFields.first_name.optional(),
					last_name: personFields.last_name.optional(),
					biological_sex: personFields.biological_sex.optional(),
					born: personFields.born.optional(),
					mothers_first_name: personFields.mothers_first_name.optional(),
					mothers_last_name: personFields.mothers_last_name.optional()
				})
			})
		},
		async ({ person_id, changes }) => {
			requireChanges(changes);
			const params = { path: { id: person_id }, header };
			const before = await read('This person', client.GET('/person/{id}', { params }));
			refuseReplacingCutTexts(before.Props ?? {}, changes);
			const after = await write(
				'this person',
				client.PATCH('/person/{id}', { params, body: changes as Schemas['PersonProperties'] })
			);
			return difference(profile(before), profile(after), changes);
		}
	);

	addWritingTool(
		server,
		viewer,
		'add_life_event',
		{
			title: 'Add life event',
			description:
				'Adds something that happened to a person: school or work (work_study), a holiday, a travel, or anything else (personal). Birth and death belong to the profile, not here. Others who took part can be tagged in the app.',
			replaces: false,
			input: z.object({
				person_id: personId,
				type: eventFields.type,
				description: eventFields.description,
				importance: eventFields.importance.default('medium'),
				from: eventFields.from.optional(),
				to: eventFields.to.optional(),
				location: place.optional()
			})
		},
		async ({ person_id, ...event }) => ({
			saved: true,
			event: lifeEvent(
				await write(
					'this person',
					client.POST('/person/{id}/life-events', {
						params: { path: { id: person_id }, header },
						body: { event }
					})
				)
			)
		})
	);

	addWritingTool(
		server,
		viewer,
		'update_life_event',
		{
			title: 'Update life event',
			description:
				'Changes some fields of a life event. Null empties the dates. Its place, stops, files and people can only be changed in the app.',
			replaces: true,
			input: z.object({
				event_id: eventId,
				version: z
					.number()
					.int()
					.describe(
						'The version from get_life_events, so that a change made meanwhile is not lost.'
					),
				changes: z.strictObject({
					type: eventFields.type.optional(),
					importance: eventFields.importance.optional(),
					description: eventFields.description.optional(),
					from: eventFields.from.nullish(),
					to: eventFields.to.nullish()
				})
			})
		},
		async ({ event_id, version, changes }) => {
			requireChanges(changes);
			const params = { path: { id: event_id }, header };
			const before = await read('This event', client.GET('/life-event/{id}', { params }));
			const after = await write(
				'this event',
				client.PATCH('/life-event/{id}', { params, body: { version, changes } })
			);
			return { ...difference(before, after, changes), version: after.version };
		}
	);

	addWritingTool(
		server,
		viewer,
		'add_recipe',
		{
			title: 'Add recipe',
			description:
				'Adds a recipe to the family cookbook. Look with list_recipes first whether it is there already.',
			replaces: false,
			input: z.object({
				person_id: personId.optional().describe('Whose recipe it is. Left out: the user.'),
				...z.object(recipeFields).partial().shape,
				name: recipeFields.name
			})
		},
		async ({ person_id = userId, ...props }) => {
			const { recipe: added } = await write(
				'this person',
				client.POST('/person/{id}/recipes', {
					params: { path: { id: person_id }, header },
					body: { recipe: props }
				})
			);
			return { saved: true, recipe: recipe(added ?? {}) };
		}
	);

	addWritingTool(
		server,
		viewer,
		'update_recipe',
		{
			title: 'Update recipe',
			description:
				'Changes some fields of a recipe. Ingredients and instructions are replaced as a whole, so read them with get_recipe first and send all of it. Null empties a field.',
			replaces: true,
			input: z.object({
				recipe_id: recipeId,
				changes: z.strictObject({
					...nullable(recipeFields),
					name: recipeFields.name.optional()
				})
			})
		},
		async ({ recipe_id, changes }) => {
			requireChanges(changes);
			const params = { path: { id: recipe_id }, header };
			const { recipe: before } = await read('This recipe', client.GET('/recipe/{id}', { params }));
			refuseReplacingCutTexts(before?.Props ?? {}, changes);
			const after = await write(
				'this recipe',
				client.PATCH('/recipe/{id}', { params, body: changes as Schemas['RecipeProperties'] })
			);
			return difference(recipe(before ?? {}), recipe(after), changes);
		}
	);

	addCommentTool(server, viewer);
}

/** Every field can be left out, or emptied with null. */
function nullable<T extends Record<string, z.ZodType>>(fields: T) {
	return Object.fromEntries(
		Object.entries(fields).map(([key, field]) => [key, field.nullish()])
	) as { [K in keyof T]: z.ZodOptional<z.ZodNullable<T[K]>> };
}

function addCommentTool(server: McpServer, viewer: Viewer): void {
	const { userId } = viewer;
	const header = userHeader(userId);

	const targets = {
		person: (id: string) => {
			const params = { path: { id: asNumber(id) }, header };
			return {
				hasOwn: async () =>
					(await read('This person', client.GET('/comment/{id}', { params }))).comments.some(
						(entry) => entry.is_mine
					),
				send: (message: string) =>
					write('this', client.POST('/comment/{id}', { params, body: { message } }))
			};
		},
		life_event: (id: string) => {
			const params = { path: { id: asUuid(id) }, header };
			return {
				hasOwn: async () =>
					(
						await read('This event', client.GET('/life-event/{id}/comment', { params }))
					).comments.some((entry) => entry.is_mine),
				send: (message: string) =>
					write('this', client.POST('/life-event/{id}/comment', { params, body: { message } }))
			};
		},
		recipe: (id: string) => {
			const params = { path: { id: asNumber(id) }, header };
			return {
				hasOwn: async () =>
					(
						await read('This recipe', client.GET('/recipe/{id}/comment', { params }))
					).comments?.some((entry) => entry.commenter?.id === userId) ?? false,
				send: (message: string) =>
					write('this', client.POST('/recipe/{id}/comment', { params, body: { message } }))
			};
		}
	};

	addWritingTool(
		server,
		viewer,
		'write_comment',
		{
			title: 'Write comment',
			description:
				'Writes a comment in the name of the user under a profile, life event or recipe, where the family can read it. Show the user the text first. Everyone can have one comment on each, and an earlier one is not replaced.',
			replaces: false,
			input: z.object({
				...commentTarget,
				text: text(5000)
			})
		},
		async ({ on, id, text }) => {
			const target = targets[on](String(id));
			if (await target.hasOwn()) {
				throw new ToolError(
					'Not saved: the user already has a comment here, which this would replace. They can edit it in the app.'
				);
			}
			await target.send(text);
			return { saved: true, text };
		}
	);
}
