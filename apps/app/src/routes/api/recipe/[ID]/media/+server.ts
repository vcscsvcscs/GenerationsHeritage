import { redirect } from '@sveltejs/kit';
import {
	deleteMediaKey,
	json,
	mediaPrefix,
	parseAndValidateUpload,
	parseMediaKey,
	storeMedia
} from '$lib/server/media';
import { requireManageRecipe } from '$lib/server/recipeAccess';
import type { RequestEvent } from './$types';

export async function POST(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return redirect(302, '/login');
	}

	const bucket = event.platform?.env?.GH_MEDIA;
	if (!bucket) {
		return new Response('Server configuration error. GH_MEDIA R2 bucket missing', {
			status: 500
		});
	}

	const recipeId = Number(event.params.ID);
	if (!Number.isInteger(recipeId) || recipeId < 0) {
		return json({ msg: 'invalid recipe id' }, 400);
	}

	const denied = await requireManageRecipe(recipeId, event.locals.session.userId);
	if (denied) {
		return denied;
	}

	// Recipes only carry photos.
	const upload = await parseAndValidateUpload(event.request, { imageOnly: true });
	if ('error' in upload) {
		return upload.error;
	}

	return storeMedia(bucket, mediaPrefix('recipes', recipeId), upload.file);
}

export async function DELETE(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return redirect(302, '/login');
	}

	const bucket = event.platform?.env?.GH_MEDIA;
	if (!bucket) {
		return new Response('Server configuration error. GH_MEDIA R2 bucket missing', {
			status: 500
		});
	}

	const recipeId = Number(event.params.ID);
	const key = event.url.searchParams.get('key') ?? '';
	if (!Number.isInteger(recipeId) || recipeId < 0) {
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
