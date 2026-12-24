import type { components } from '$lib/api/api.gen';
import { client } from '$lib/api/client';
import {
	badRequest,
	noStore,
	readJson,
	toResponse,
	userHeader,
	withSessionAndId
} from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const GET = withSessionAndId(async (_event: RequestEvent, userId, id) =>
	noStore(
		toResponse(
			await client.GET('/person/{id}/health-records', {
				params: { path: { id }, header: userHeader(userId) }
			})
		)
	)
);

export const POST = withSessionAndId(async (event: RequestEvent, userId, id) => {
	const body = await readJson<components['schemas']['HealthRecordInput']>(event.request);
	if (!body) return badRequest('Invalid JSON');

	return noStore(
		toResponse(
			await client.POST('/person/{id}/health-records', {
				params: { path: { id }, header: userHeader(userId) },
				body
			})
		)
	);
});
