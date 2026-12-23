import { deleteMediaKey, json, parseMediaKey, unauthenticated } from '$lib/server/media';
import { requireManageRecipe } from '$lib/server/recipeAccess';
import type { RequestEvent } from './$types';

const MISSING_BUCKET = 'Server configuration error. GH_MEDIA R2 bucket missing';

export async function DELETE(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return unauthenticated();
	}

	const bucket = event.platform?.env?.GH_MEDIA;
	if (!bucket) {
		return new Response(MISSING_BUCKET, { status: 500 });
	}

	const recipeId = Number(event.params.ID);
	const key = event.url.searchParams.get('key') ?? '';
	if (!Number.isInteger(recipeId) || recipeId <= 0) {
		return json({ msg: 'invalid recipe id' }, 400);
	}
	const parsed = parseMediaKey(key);
	if (parsed?.scope !== 'recipes' || parsed.id !== recipeId) {
		return json({ msg: 'invalid media key' }, 400);
	}

	const denied = await requireManageRecipe(recipeId, event.locals.session.userId);
	if (denied) {
		return denied;
	}

	return deleteMediaKey(bucket, key);
}
