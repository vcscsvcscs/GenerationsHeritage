import { client } from '$lib/api/client';
import { cleanupMediaAfterHardDelete } from '$lib/server/media';
import { toResponse, userHeader, withSessionAndId } from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const DELETE = withSessionAndId(async (event: RequestEvent, userId, id) => {
	const result = await client.DELETE('/recipe/{id}/hard-delete', {
		params: { path: { id }, header: userHeader(userId) }
	});
	if (result.response.ok) {
		await cleanupMediaAfterHardDelete(event.platform, 'recipes', id);
	}
	return toResponse(result);
});
