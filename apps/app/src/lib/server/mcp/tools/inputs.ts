import { z } from 'zod';

export const personId = z.number().int().min(0);
export const recipeId = z.number().int().min(0);

export const offset = z
	.number()
	.int()
	.min(0)
	.default(0)
	.describe('To get the rest of a long answer: its next_offset. Leave the other inputs the same.');
