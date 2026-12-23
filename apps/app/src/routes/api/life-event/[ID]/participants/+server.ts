import { client } from '$lib/api/client';
import {
	badRequest,
	readJson,
	toResponse,
	userHeader,
	withSessionAndUuid
} from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const POST = withSessionAndUuid(async (event: RequestEvent, userId, id) => {
	const body = await readJson<{ person_ids: number[] }>(event.request);
	if (!Array.isArray(body?.person_ids)) return badRequest('Invalid people');

	return toResponse(
		await client.POST('/life-event/{id}/participants', {
			params: { path: { id }, header: userHeader(userId) },
			body
		})
	);
});
