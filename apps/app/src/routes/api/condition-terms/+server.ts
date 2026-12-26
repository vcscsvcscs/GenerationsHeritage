import type { components } from '$lib/api/api.gen';
import { client } from '$lib/api/client';
import {
	badRequest,
	noStore,
	readJson,
	toResponse,
	userHeader,
	withSession
} from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const POST = withSession(async (event: RequestEvent, userId) => {
	const body = await readJson<components['schemas']['ConditionTermInput']>(event.request);
	if (!body) return badRequest('Invalid JSON');

	return noStore(
		toResponse(
			await client.POST('/condition-terms', {
				params: { header: userHeader(userId) },
				body
			})
		)
	);
});
