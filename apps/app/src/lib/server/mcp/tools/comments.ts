import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { client } from '$lib/api/client';
import { userHeader } from '$lib/server/proxy';
import { comment, recipeComment } from '../shape';
import { addReadingTool, page, read, ToolError, type Viewer } from '../tool';
import { offset } from './inputs';

const WRONG_ID =
	'This is not an id of that kind. People and recipes have numbers, events longer ids.';

function asNumber(id: string): number {
	if (!/^\d{1,15}$/.test(id)) throw new ToolError(WRONG_ID);
	return Number(id);
}

function asUuid(id: string): string {
	if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new ToolError(WRONG_ID);
	return id;
}

export function addCommentTools(server: McpServer, viewer: Viewer): void {
	const header = userHeader(viewer.userId);

	const load = {
		person: async (id: string) =>
			(
				await read(
					'This person',
					client.GET('/comment/{id}', { params: { path: { id: asNumber(id) }, header } })
				)
			).comments.map(comment),
		life_event: async (id: string) =>
			(
				await read(
					'This event',
					client.GET('/life-event/{id}/comment', { params: { path: { id: asUuid(id) }, header } })
				)
			).comments.map(comment),
		recipe: async (id: string) =>
			(
				await read(
					'This recipe',
					client.GET('/recipe/{id}/comment', { params: { path: { id: asNumber(id) }, header } })
				)
			).comments?.map(recipeComment) ?? []
	};

	addReadingTool(
		server,
		viewer,
		'get_comments',
		{
			title: 'Get comments',
			description:
				'What relatives wrote under the profile of a person, a life event or a recipe: memories, corrections, stories.',
			input: z.object({
				on: z.enum(['person', 'life_event', 'recipe']),
				id: z
					.union([z.string().max(50), z.number().int().min(0)])
					.describe('The id of that person, event or recipe.'),
				offset
			})
		},
		async ({ on, id, offset }) => page('comments', await load[on](String(id)), offset)
	);
}
