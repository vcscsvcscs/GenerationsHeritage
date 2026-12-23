import { describe, expect, it } from 'vitest';
import { fromRecipeComment, sortComments, type CommentEntry } from './api';

const entry = (id: string, was_there?: boolean): CommentEntry => ({
	id,
	is_mine: false,
	message: id,
	sent_at: 0,
	commenter: { hidden: true },
	was_there
});

describe('comments', () => {
	it('puts people who were there first and keeps the order otherwise', () => {
		const sorted = sortComments([entry('a', false), entry('b', true), entry('c', false)]);
		expect(sorted.map((c) => c.id)).toEqual(['b', 'a', 'c']);
	});

	it('recognises the own recipe comment', () => {
		const comment = { comment: { message: 'Hi', sent_at: 5 }, commenter: { id: 3 } };
		expect(fromRecipeComment(comment, 3)).toMatchObject({ id: '3', is_mine: true, sent_at: 5 });
		expect(fromRecipeComment(comment, null).is_mine).toBe(false);
	});
});
