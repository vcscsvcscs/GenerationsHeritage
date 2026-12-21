import { redirect } from '@sveltejs/kit';
import {
	deleteMediaKey,
	json,
	mediaPrefix,
	parseAndValidateUpload,
	parseMediaKey,
	requireManage,
	storeMedia
} from '$lib/server/media';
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

	const personId = Number(event.params.ID);
	const userId = event.locals.session.userId;
	if (!Number.isInteger(personId) || personId < 0) {
		return json({ msg: 'invalid person id' }, 400);
	}

	const kind = event.url.searchParams.get('kind');
	if (kind !== null && kind !== 'profile_picture') {
		return json({ msg: 'invalid kind' }, 400);
	}

	const denied = await requireManage(personId, userId);
	if (denied) {
		return denied;
	}

	const upload = await parseAndValidateUpload(event.request, {
		imageOnly: kind === 'profile_picture'
	});
	if ('error' in upload) {
		return upload.error;
	}

	return storeMedia(bucket, mediaPrefix('people', personId), upload.file);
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

	const personId = Number(event.params.ID);
	const key = event.url.searchParams.get('key') ?? '';
	if (!Number.isInteger(personId) || personId < 0) {
		return json({ msg: 'invalid person id' }, 400);
	}
	const parsed = parseMediaKey(key);
	if (parsed?.scope !== 'people' || parsed.id !== personId) {
		return json({ msg: 'invalid media key' }, 400);
	}

	const denied = await requireManage(personId, event.locals.session.userId);
	if (denied) {
		return denied;
	}

	return deleteMediaKey(bucket, key);
}
