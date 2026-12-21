import { client } from '$lib/api/client';
import { json } from '$lib/server/media';

/** Whether the user may read the recipe, as decided by the db-adapter. Fails closed on errors. */
export async function canViewRecipe(recipeId: number, userId: number): Promise<boolean> {
	try {
		const recipe = await client.GET('/recipe/{id}', {
			params: { path: { id: recipeId }, header: { 'X-User-ID': userId } }
		});
		return recipe.response.ok;
	} catch (error) {
		console.error('Error checking recipe access', error);
		return false;
	}
}

/**
 * Asks the db-adapter whether the user may manage the recipe (creator, listed admin or
 * admin of the creator). Returns an error response, or null when allowed.
 */
export async function requireManageRecipe(
	recipeId: number,
	userId: number
): Promise<Response | null> {
	let status: number;
	try {
		const manage = await client.GET('/recipe/{id}/manage', {
			params: { path: { id: recipeId }, header: { 'X-User-ID': userId } }
		});
		status = manage.response.status;
	} catch (error) {
		console.error('Error checking recipe manage permission', error);
		return json({ msg: 'permission check unavailable' }, 502);
	}

	if (status >= 200 && status < 300) {
		return null;
	}
	if (status === 401 || status === 403) {
		return json({ msg: 'user can not manage this recipe' }, 403);
	}
	if (status === 404) {
		return json({ msg: 'recipe not found' }, 404);
	}
	return json({ msg: 'permission check failed' }, 502);
}
