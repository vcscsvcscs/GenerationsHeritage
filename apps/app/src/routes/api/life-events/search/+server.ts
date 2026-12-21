import { client } from '$lib/api/client';
import { badRequest, readJson, toResponse, userHeader, withSession } from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const POST = withSession(async (event: RequestEvent, userId) => {
	const body = await readJson<{ person_ids: number[] }>(event.request);
	if (!Array.isArray(body?.person_ids)) return badRequest('Invalid people');

	return toResponse(
		await client.POST('/life-events/search', {
			params: { header: userHeader(userId) },
			body
		})
	);
});
