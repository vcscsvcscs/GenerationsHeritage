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
 * Counterpart of requireManage in media.ts for what the db-adapter reports `can_edit` on, so that
 * its rules are not mirrored here. Returns an error response, or null when allowed.
 */
export async function requireCanEdit(
	entity: string,
	load: () => Promise<{ data?: { can_edit?: boolean }; response: Response }>
): Promise<Response | null> {
	let status: number;
	let canEdit = false;
	try {
		const result = await load();
		status = result.response.status;
		canEdit = result.data?.can_edit === true;
	} catch (error) {
		console.error(`Error checking ${entity} permission`, error);
		return json({ msg: 'permission check unavailable' }, 502);
	}

	if (status >= 200 && status < 300) {
		return canEdit ? null : json({ msg: `user can not manage this ${entity}` }, 403);
	}
	if (status === 401 || status === 403) {
		return json({ msg: `user can not manage this ${entity}` }, 403);
	}
	if (status === 404) {
		return json({ msg: `${entity} not found` }, 404);
	}
	return json({ msg: 'permission check failed' }, 502);
}

export const requireManageRecipe = (id: number, userId: number): Promise<Response | null> =>
	requireCanEdit('recipe', () =>
		client.GET('/recipe/{id}', { params: { path: { id }, header: { 'X-User-ID': userId } } })
	);
