import { client } from '$lib/api/client';
import { noStore, toResponse, userHeader, withSessionAndId } from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const GET = withSessionAndId(async (_event: RequestEvent, userId, id) =>
	noStore(
		toResponse(
			await client.GET('/person/{id}/health-audience', {
				params: { path: { id }, header: userHeader(userId) }
			})
		)
	)
);
