import {
	deleteMediaKey,
	json,
	parseMediaKey,
	requireManage,
	unauthenticated
} from '$lib/server/media';
import type { RequestEvent } from './$types';

export async function DELETE(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return unauthenticated();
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
