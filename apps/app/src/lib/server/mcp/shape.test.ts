import { beforeEach, describe, expect, it, vi } from 'vitest';
import openapi from '../../../../../../api/openapi.json';

vi.mock('$lib/api/client', async () => ({ client: (await import('./test-tools')).client }));

import { answers, resetAnswers, use } from './test-tools';

type Schema = {
	$ref?: string;
	type?: string;
	format?: string;
	enum?: string[];
	allOf?: Schema[];
	items?: Schema;
	properties?: Record<string, Schema>;
};
type Json = Record<string, unknown>;

const schemas = openapi.components.schemas as unknown as Record<string, Schema>;

/** The answer with every field that the API describes, with one item in each list. */
function sample(schema: Schema): unknown {
	if (schema.$ref) return sample(schemas[schema.$ref.split('/').at(-1)!]);
	if (schema.allOf) return Object.assign({}, ...schema.allOf.map(sample));
	if (schema.enum) return schema.enum[0];
	if (schema.properties) {
		return Object.fromEntries(
			Object.entries(schema.properties).map(([key, value]) => [key, sample(value)])
		);
	}
	switch (schema.type) {
		case 'array':
			return [sample(schema.items!)];
		case 'integer':
		case 'number':
			return 7;
		case 'boolean':
			return false;
		case 'string':
			return schema.format === 'date' ? '1950-01-01' : 'text';
		default:
			throw new Error(`Teach the test this kind of field: ${JSON.stringify(schema)}`);
	}
}

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** The path of every value, such as recipe.Props.name. Lists have an index. */
const paths = (value: unknown, path: string[] = []): string[][] =>
	isObject(value)
		? Object.entries(value).flatMap(([key, inner]) => paths(inner, [...path, key]))
		: [path];

function change(value: unknown): unknown {
	if (typeof value === 'number') return value + 90_000;
	if (typeof value === 'boolean') return !value;
	return value === '1950-01-01' ? '1960-02-02' : `${value} changed`;
}

function changed(root: unknown, path: string[]): unknown {
	const copy = structuredClone(root);
	const holder = path.slice(0, -1).reduce((value, key) => value[key] as Json, copy as Json);
	const last = path.at(-1)!;
	holder[last] = change(holder[last]);
	return copy;
}

/** The fields that make a difference to what a tool answers, and all there are. */
async function visibleFields(endpoint: string, answer: unknown, tool: string, input: object) {
	answers[endpoint] = answer;
	const before = await use(tool, input);
	expect(before.error).toBeUndefined();

	const visible = new Set<string>();
	for (const path of paths(answer)) {
		answers[endpoint] = changed(answer, path);
		const name = path.filter((key) => !/^\d+$/.test(key)).join('.');
		if (JSON.stringify(await use(tool, input)) !== JSON.stringify(before)) visible.add(name);
	}
	return [...visible].sort();
}

const under = (prefix: string, fields: string) =>
	fields
		.trim()
		.split(/\s+/)
		.map((field) => `${prefix}${field}`);

beforeEach(() => {
	resetAnswers();
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

// If one of these fails after a change to the API or to shape.ts: may the provider of any AI app
// that a relative connects really get this field?
describe('nothing but the listed fields leaves the app', () => {
	it('profile', async () => {
		const answer = sample(schemas.Person);
		expect(await visibleFields('GET /person/{id}', answer, 'get_person', { person_id: 7 })).toEqual(
			[
				'Id',
				'Restricted',
				...under(
					'Props.',
					`first_name middle_name last_name titles suffixes extra_names aliases biological_sex
					born place_of_birth died place_of_death mothers_first_name mothers_last_name
					occupations hair_colour eye_colour sports hobbies interests
					languages.language languages.level residence.city residence.country
					notes.date notes.title notes.note`
				)
			].sort()
		);
	});

	it('own name', async () => {
		const answer = sample(schemas.Person);
		expect(await visibleFields('GET /person/{id}', answer, 'whoami', {})).toEqual(
			under('Props.', 'first_name last_name middle_name')
		);
	});

	const tree = () => {
		const [me, father] = [7, 8].map((id) => ({
			...(sample(schemas.OptimizedPersonNode) as Json),
			id
		}));
		const link = sample(schemas.dbtypeRelationship) as { Props: Json };
		// Of the lineages, only some change the words for a relation.
		link.Props.lineage = 'adoptive';
		return {
			people: [me, father],
			relationships: [{ ...link, Type: 'Parent', StartId: 7, EndId: 8 }]
		};
	};
	// The sex only makes the difference between a father and a parent.
	const inTree = under('people.', 'id first_name middle_name last_name born died biological_sex');

	it('search', async () => {
		expect(await visibleFields('GET /family-tree-with-spouses', tree(), 'find_people', {})).toEqual(
			[...inTree, ...under('relationships.', 'Type StartId EndId Props.lineage')].sort()
		);
	});

	it('family tree', async () => {
		expect(
			await visibleFields('GET /family-tree-with-spouses', tree(), 'get_family_tree', {
				person_id: 7
			})
		).toEqual(
			[
				...inTree,
				...under(
					'relationships.',
					'Type StartId EndId Props.lineage Props.from Props.to Props.notes'
				)
			].sort()
		);
	});

	it('life events', async () => {
		const answer = sample(schemas.LifeEvents);
		expect(
			await visibleFields('POST /life-events/search', answer, 'get_life_events', {
				person_ids: [7]
			})
		).toEqual(
			under(
				'events.',
				`id version type importance from to description comment_count
				location.lat location.lng location.description
				stops.type stops.importance stops.from stops.to stops.description stops.transport
				stops.location.lat stops.location.lng stops.location.description
				participants.status participants.person.hidden participants.person.id
				participants.person.first_name participants.person.last_name`
			).sort()
		);
	});

	it.each([
		['person', 7, 'GET /comment/{id}'],
		['life_event', '01234567-89ab-cdef-0123-456789abcdef', 'GET /life-event/{id}/comment']
	])('comments on a %s', async (on, id, endpoint) => {
		const answer = sample(schemas.CommentEntries);
		expect(await visibleFields(endpoint, answer, 'get_comments', { on, id })).toEqual(
			under(
				'comments.',
				`message sent_at edited was_there
				commenter.hidden commenter.id commenter.first_name commenter.last_name`
			).sort()
		);
	});

	it('comments on a recipe', async () => {
		const answer = sample(schemas.RecipeComments);
		expect(
			await visibleFields('GET /recipe/{id}/comment', answer, 'get_comments', {
				on: 'recipe',
				id: 7
			})
		).toEqual(
			under(
				'comments.',
				`comment.message comment.sent_at comment.edited
				commenter.id commenter.first_name commenter.last_name`
			).sort()
		);
	});

	it('cookbook', async () => {
		const answer = sample(schemas.Cookbook);
		expect(await visibleFields('GET /cookbook', answer, 'list_recipes', {})).toEqual(
			under(
				'entries.',
				`recipe.Id recipe.Props.name recipe.Props.category recipe.Props.origin
				added_by.id added_by.first_name added_by.last_name`
			).sort()
		);
	});

	it('recipe', async () => {
		answers['GET /recipe/{id}/variations'] = { variations: [] };
		const answer = sample(schemas.RecipeDetails);
		expect(await visibleFields('GET /recipe/{id}', answer, 'get_recipe', { recipe_id: 7 })).toEqual(
			[
				'recipe.Id',
				...under(
					'recipe.Props.',
					`name category origin first_recorded description ingredients instructions notes
					others_said.id others_said.name others_said.said`
				)
			].sort()
		);
	});

	it('variations of a recipe', async () => {
		answers['GET /recipe/{id}'] = { recipe: { Id: 7 } };
		const answer = { variations: [sample(schemas.RecipeVariation)] };
		expect(
			await visibleFields('GET /recipe/{id}/variations', answer, 'get_recipe', { recipe_id: 7 })
		).toEqual(
			under(
				'variations.',
				`variation.Id variation.Props.name variation_relationship.notes
				creator.id creator.first_name creator.last_name`
			).sort()
		);
	});
});
