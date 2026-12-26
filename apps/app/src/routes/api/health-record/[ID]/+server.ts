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

export const PATCH = withSessionAndUuid(async (event: RequestEvent, userId, id) => {
	const body = await readJson<{
		changes: components['schemas']['HealthRecordChanges'];
		version: number;
	}>(event.request);
	if (!body?.changes) return badRequest('Invalid health record');

	return noStore(
		toResponse(
			await client.PATCH('/health-record/{id}', {
				params: { path: { id }, header: userHeader(userId) },
				body
			})
		)
	);
});

export const DELETE = withSessionAndUuid(async (event: RequestEvent, userId, id) => {
	const version = Number(event.url.searchParams.get('version'));
	if (!Number.isInteger(version) || version < 1) return badRequest('Invalid version');

	return noStore(
		toResponse(
			await client.DELETE('/health-record/{id}', {
				params: { path: { id }, query: { version }, header: userHeader(userId) }
			})
		)
	);
});
