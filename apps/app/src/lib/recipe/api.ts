import { call, json } from '$lib/api/call';
import type { components } from '$lib/api/api.gen';
import type { RecipeProperties } from './model';

export type { ApiResult } from '$lib/api/call';

type Schemas = components['schemas'];

export const getPersonRecipes = (personId: number | 'me') =>
	call<Schemas['PersonRecipes']>(`/api/recipe/person/${personId}`);

export const getCookbook = (distance: number) =>
	call<Schemas['Cookbook']>(`/api/cookbook?distance=${distance}`);

export const getRecipe = (id: number) => call<Schemas['RecipeDetails']>(`/api/recipe/${id}`);

export const createRecipe = (
	personId: number,
	recipe: RecipeProperties,
	relationship?: Schemas['LikesProperties']
) =>
	call<{ recipe?: Schemas['Recipe'] }>(
		`/api/recipe/person/${personId}`,
		json('POST', { recipe, relationship })
	);

export const updateRecipe = (id: number, recipe: RecipeProperties) =>
	call<unknown>(`/api/recipe/${id}`, json('PATCH', recipe));

export const deleteRecipe = (id: number) =>
	call<unknown>(`/api/recipe/${id}`, { method: 'DELETE' });

export const likeRecipe = (id: number) =>
	call<Schemas['Likes']>(
		`/api/recipe/${id}/relationship`,
		json('POST', { relationship: { like_it: true } })
	);

/** Only what is sent changes. Rating a recipe also likes it, as the rating is stored on the like. */
export const rateRecipe = (id: number, rating: number) =>
	call<Schemas['Likes']>(
		`/api/recipe/${id}/relationship`,
		json('POST', { relationship: { like_it: true, rating } })
	);

export const unlikeRecipe = (id: number) =>
	call<{ deleted_recipe?: number }>(`/api/recipe/${id}/relationship?personId=me`, {
		method: 'DELETE'
	});

export const getComments = (recipeId: number) =>
	call<Schemas['RecipeComments']>(`/api/recipe/${recipeId}/comment`);

export const postComment = (recipeId: number, message: string) =>
	call<Schemas['RecipeComment']>(`/api/recipe/${recipeId}/comment`, json('POST', { message }));

export const editComment = (recipeId: number, message: string) =>
	call<Schemas['RecipeComment']>(`/api/recipe/${recipeId}/comment`, json('PATCH', { message }));

export const deleteComment = (recipeId: number) =>
	call<unknown>(`/api/recipe/${recipeId}/comment`, { method: 'DELETE' });

export const getVariations = (recipeId: number) =>
	call<{ variations?: Schemas['RecipeVariation'][] }>(`/api/recipe/${recipeId}/variations`);

export const createVariation = (recipeId: number, recipe: RecipeProperties, notes: string) =>
	call<{ recipe?: Schemas['Recipe'] }>(
		`/api/recipe/${recipeId}/variation`,
		json('POST', { recipe, variation_notes: notes.trim() === '' ? null : notes.trim() })
	);
