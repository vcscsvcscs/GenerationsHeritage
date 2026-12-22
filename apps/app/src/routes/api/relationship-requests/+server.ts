import { client } from '$lib/api/client';
import { toResponse, userHeader, withSession } from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const GET = withSession(async (_event: RequestEvent, userId) =>
	toResponse(await client.GET('/relationship-requests', { params: { header: userHeader(userId) } }))
);
