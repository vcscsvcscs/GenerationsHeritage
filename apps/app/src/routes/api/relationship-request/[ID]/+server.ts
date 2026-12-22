import { client } from '$lib/api/client';
import { toResponse, userHeader, withSessionAndUuid } from '$lib/server/proxy';
import type { RequestEvent } from './$types';

/** Agrees to the relationship. */
export const POST = withSessionAndUuid(async (_event: RequestEvent, userId, id) =>
	toResponse(
		await client.POST('/relationship-request/{id}', {
			params: { path: { id }, header: userHeader(userId) }
		})
	)
);

/** Declines it, or withdraws the user's own request. */
export const DELETE = withSessionAndUuid(async (_event: RequestEvent, userId, id) =>
	toResponse(
		await client.DELETE('/relationship-request/{id}', {
			params: { path: { id }, header: userHeader(userId) }
		})
	)
);
