import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { client } from '$lib/api/client';
import { byDate, overlaps } from '$lib/events/dates';
import { userHeader } from '$lib/server/proxy';
import { lifeEvent } from '../shape';
import { addReadingTool, page, read, type Viewer } from '../tool';
import { offset, personId } from './inputs';

const date = z
	.string()
	.regex(/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/, 'YYYY, YYYY-MM or YYYY-MM-DD');

export function addEventTools(server: McpServer, viewer: Viewer): void {
	const { userId } = viewer;

	addReadingTool(
		server,
		viewer,
		'get_life_events',
		{
			title: 'Get life events',
			description:
				'What happened in the life of one or more people, oldest first: school and work (work_study), holidays, travels with their stops, and personal events. An event several of them took part in is given once. Dates can be just a year or month. Birth and death are in get_person, not here.',
			input: z.object({
				person_ids: z.array(personId).min(1).max(20).describe('Ids from whoami or find_people.'),
				types: z.array(z.enum(['work_study', 'holiday', 'personal', 'travel'])).optional(),
				from: date
					.optional()
					.describe('Only events at or after this: YYYY, YYYY-MM or YYYY-MM-DD.'),
				to: date.optional().describe('Only events at or before this: YYYY, YYYY-MM or YYYY-MM-DD.'),
				offset
			})
		},
		async ({ person_ids, types, from, to, offset }) => {
			const { events } = await read(
				'This person',
				client.POST('/life-events/search', {
					params: { header: userHeader(userId) },
					body: { person_ids }
				})
			);
			const ofType = events.filter(({ type }) => !types?.length || types.includes(type));
			const isRange = from !== undefined || to !== undefined;
			const dated = ofType.filter((event) => !isRange || event.from || event.to);
			const undated = ofType.length - dated.length;
			const found = dated
				.filter((event) => overlaps(event, from ?? null, to ?? null))
				.sort(byDate)
				.map(lifeEvent);
			return {
				...page('events', found, offset),
				...(undated > 0 && { left_out_without_a_date: undated })
			};
		}
	);
}
