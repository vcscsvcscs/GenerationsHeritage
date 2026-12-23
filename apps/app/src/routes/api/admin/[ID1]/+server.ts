import { client } from '$lib/api/client';
import { badRequest, toResponse, userHeader, withSession } from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const GET = withSession(async (event: RequestEvent, userId) => {
	const id1 = Number(event.params.ID1);
	if (!Number.isInteger(id1)) return badRequest('Invalid ID');

	return toResponse(
		await client.GET('/admin/{id1}', {
			params: { path: { id1 }, header: userHeader(userId) }
		})
	);
});
