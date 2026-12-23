import { client } from '$lib/api/client';
import type { components } from '$lib/api/api.gen';
import { badRequest, readJson, toResponse, userHeader, withSessionAndId } from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const POST = withSessionAndId(async (event: RequestEvent, userId, id) => {
	const body = await readJson<{
		event: components['schemas']['LifeEventInput'];
		participant_ids?: number[];
	}>(event.request);
	if (!body?.event) return badRequest('Invalid life event');

	return toResponse(
		await client.POST('/person/{id}/life-events', {
			params: { path: { id }, header: userHeader(userId) },
			body
		})
	);
});
