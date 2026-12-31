import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { client } from '$lib/api/client';
import { plain } from '$lib/plain';
import { userHeader } from '$lib/server/proxy';
import { known, recipe, recipeSummary, recipeVariation } from '../shape';
import { addReadingTool, page, read, type Viewer } from '../tool';
import { offset, recipeId } from './inputs';

/** The cookbook reaches as far through the family as on the recipes page of the app. */
const DISTANCE = 5;

export function addRecipeTools(server: McpServer, viewer: Viewer): void {
	const header = userHeader(viewer.userId);

	addReadingTool(
		server,
		viewer,
		'list_recipes',
		{
			title: 'List recipes',
			description:
				'The recipes of the family by name, with who added them. For ingredients and instructions use get_recipe.',
			input: z.object({
				search: z
					.string()
					.max(200)
					.optional()
					.describe(
						'Words from the name, category, origin, description, ingredients or whoever added it. All of them have to match. Accents and case do not matter.'
					),
				offset
			})
		},
		async ({ search, offset }) => {
			const cookbook = await read(
				'The cookbook',
				client.GET('/cookbook', { params: { query: { distance: DISTANCE }, header } })
			);
			const words = plain(search).split(/\s+/).filter(Boolean);
			const matches = (cookbook.entries ?? []).filter(({ recipe, added_by }) => {
				const { name, category, origin, description, ingredients } = recipe?.Props ?? {};
				const text = plain(
					[
						name,
						category,
						origin,
						description,
						...(ingredients ?? []),
						added_by?.first_name,
						added_by?.last_name
					].join(' ')
				);
				return words.every((word) => text.includes(word));
			});
			return page('recipes', matches.map(recipeSummary), offset);
		}
	);

	addReadingTool(
		server,
		viewer,
		'get_recipe',
		{
			title: 'Get recipe',
			description:
				'One recipe with its ingredients, instructions and notes, and the variations relatives made of it.',
			input: z.object({ recipe_id: recipeId.describe('The id from list_recipes.') })
		},
		async ({ recipe_id }) => {
			const params = { path: { id: recipe_id }, header };
			const [details, { variations }] = await Promise.all([
				read('This recipe', client.GET('/recipe/{id}', { params })),
				read('This recipe', client.GET('/recipe/{id}/variations', { params }))
			]);
			return known({
				...recipe(details.recipe ?? {}),
				variations: variations?.map(recipeVariation)
			});
		}
	);
}
