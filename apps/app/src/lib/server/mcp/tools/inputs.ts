import { z } from 'zod';
import { ToolError } from '../tool';

export const personId = z.number().int().min(0);
export const recipeId = z.number().int().min(0);
export const eventId = z.guid().describe('The id from get_life_events.');

export const eventDate = z
	.string()
	.regex(/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/, 'YYYY, YYYY-MM or YYYY-MM-DD');

/** What a comment is about. */
export const commentTarget = {
	on: z.enum(['person', 'life_event', 'recipe']),
	id: z
		.union([z.string().max(50), z.number().int().min(0)])
		.describe('The id of that person, event or recipe.')
};

const WRONG_ID =
	'This is not an id of that kind. People and recipes have numbers, events longer ids.';

export function asNumber(id: string): number {
	if (!/^\d{1,15}$/.test(id)) throw new ToolError(WRONG_ID);
	return Number(id);
}

export function asUuid(id: string): string {
	if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new ToolError(WRONG_ID);
	return id;
}

export const offset = z
	.number()
	.int()
	.min(0)
	.default(0)
	.describe('To get the rest of a long answer: its next_offset. Leave the other inputs the same.');
