import { client } from '$lib/api/client';
import { noStore, toResponse, userHeader, withSession } from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const GET = withSession(async (_event: RequestEvent, userId) =>
	noStore(
		toResponse(await client.GET('/family-health', { params: { header: userHeader(userId) } }))
	)
);
