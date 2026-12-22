import { client } from '$lib/api/client';
import type { components } from '$lib/api/api.gen';
import { cleanupMediaAfterHardDelete } from '$lib/server/media';
import {
	badRequest,
	readJson,
	toResponse,
	userHeader,
	withSessionAndUuid
} from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const GET = withSessionAndUuid(async (_event: RequestEvent, userId, id) =>
	toResponse(
		await client.GET('/life-event/{id}', {
			params: { path: { id }, header: userHeader(userId) }
		})
	)
);

export const PATCH = withSessionAndUuid(async (event: RequestEvent, userId, id) => {
	const body = await readJson<{
		changes: components['schemas']['LifeEventChanges'];
		version: number;
	}>(event.request);
	if (!body?.changes) return badRequest('Invalid life event');

	return toResponse(
		await client.PATCH('/life-event/{id}', {
			params: { path: { id }, header: userHeader(userId) },
			body
		})
	);
});

export const DELETE = withSessionAndUuid(async (event: RequestEvent, userId, id) => {
	const version = Number(event.url.searchParams.get('version'));
	if (!Number.isInteger(version) || version < 1) return badRequest('Invalid version');

	const result = await client.DELETE('/life-event/{id}', {
		params: { path: { id }, query: { version }, header: userHeader(userId) }
	});
	if (result.response.ok) await cleanupMediaAfterHardDelete(event.platform, 'events', id);
	return toResponse(result);
});
