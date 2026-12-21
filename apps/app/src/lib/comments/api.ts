import type { components } from '$lib/api/api.gen';
import { call, json, type ApiResult } from '$lib/api/call';
import * as recipes from '$lib/recipe/api';
import type { RecipeComment } from '$lib/recipe/model';

export type CommentEntry = components['schemas']['CommentEntry'];

/** Where comments are kept. Everyone has at most one comment there. */
export type CommentSource = {
	list: () => Promise<ApiResult<CommentEntry[]>>;
	post: (message: string) => Promise<ApiResult<CommentEntry>>;
	edit: (message: string) => Promise<ApiResult<CommentEntry>>;
	remove: () => Promise<ApiResult<unknown>>;
};

function map<A, B>(result: ApiResult<A>, convert: (data: A) => B): ApiResult<B> {
	return result.ok ? { ok: true, data: convert(result.data) } : result;
}

function source(url: string): CommentSource {
	return {
		list: async () =>
			map(await call<components['schemas']['CommentEntries']>(url), ({ comments }) => comments),
		post: (message) => call(url, json('POST', { message })),
		edit: (message) => call(url, json('PATCH', { message })),
		remove: () => call(url, { method: 'DELETE' })
	};
}

export const profileComments = (personId: number | string) => source(`/api/comment/${personId}`);

export const eventComments = (eventId: string) => source(`/api/life-event/${eventId}/comment`);

export const fromRecipeComment = (
	{ comment, commenter }: RecipeComment,
	userId: number | null
): CommentEntry => ({
	id: String(commenter?.id),
	is_mine: userId !== null && commenter?.id === userId,
	message: comment?.message ?? '',
	sent_at: comment?.sent_at ?? 0,
	edited: comment?.edited ?? undefined,
	commenter: { ...commenter, hidden: false } as CommentEntry['commenter']
});

export function recipeComments(recipeId: number, userId: number | null): CommentSource {
	const convert = (comment: RecipeComment) => fromRecipeComment(comment, userId);
	return {
		list: async () =>
			map(await recipes.getComments(recipeId), (data) => (data.comments ?? []).map(convert)),
		post: async (message) => map(await recipes.postComment(recipeId, message), convert),
		edit: async (message) => map(await recipes.editComment(recipeId, message), convert),
		remove: () => recipes.deleteComment(recipeId)
	};
}

/** People who were there come first, otherwise the order stays. */
export const sortComments = (comments: CommentEntry[]): CommentEntry[] =>
	[...comments].sort((a, b) => Number(b.was_there ?? false) - Number(a.was_there ?? false));
