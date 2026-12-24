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

/** A POST, as what is searched for must not end up in the logs of request addresses. */
export const POST = withSession(async (event: RequestEvent, userId) => {
	const body = await readJson<{
		q?: string;
		category?: components['schemas']['ConditionCategory'];
	}>(event.request);
	if (typeof body?.q !== 'string') return badRequest('Invalid search');

	return noStore(
		toResponse(
			await client.POST('/condition-terms/search', {
				params: { header: userHeader(userId) },
				body: { q: body.q, category: body.category }
			})
		)
	);
});
