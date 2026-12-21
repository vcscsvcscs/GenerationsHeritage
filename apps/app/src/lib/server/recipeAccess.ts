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

// TODO(recipes): implement once the db-adapter exposes a recipe manage-permission check
// (owner or admin of the owner, mirroring requireManage in media.ts). Denies for now.
// Returns an error response, or null when allowed.
export async function requireManageRecipe(
	recipeId: number,
	userId: number
): Promise<Response | null> {
	void recipeId;
	void userId;
	return json({ msg: 'user can not manage this recipe' }, 403);
}
