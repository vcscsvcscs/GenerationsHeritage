import type { components } from '$lib/api/api.gen';
import { client } from '$lib/api/client';
import {
	badRequest,
	noStore,
	readJson,
	toResponse,
	userHeader,
	withSessionAndUuid
} from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const POST = withSessionAndUuid(async (event: RequestEvent, userId, id) => {
	const body = await readJson<components['schemas']['ConditionName']>(event.request);
	if (!body) return badRequest('Invalid JSON');

	return noStore(
		toResponse(
			await client.POST('/condition-terms/{id}/names', {
				params: { path: { id }, header: userHeader(userId) },
				body
			})
		)
	);
});
