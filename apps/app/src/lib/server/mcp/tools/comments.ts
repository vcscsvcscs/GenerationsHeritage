import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { client } from '$lib/api/client';
import { userHeader } from '$lib/server/proxy';
import { comment, recipeComment } from '../shape';
import { addReadingTool, page, read, type Viewer } from '../tool';
import { asNumber, asUuid, commentTarget, offset } from './inputs';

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
				...commentTarget,
				offset
			})
		},
		async ({ on, id, offset }) => page('comments', await load[on](String(id)), offset)
	);
}
