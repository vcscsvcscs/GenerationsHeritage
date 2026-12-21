import { client } from '$lib/api/client';
import {
	badRequest,
	readMessage,
	toResponse,
	userHeader,
	withSessionAndUuid
} from '$lib/server/proxy';
import type { RequestEvent } from './$types';

export const GET = withSessionAndUuid(async (_event: RequestEvent, userId, id) =>
	toResponse(
		await client.GET('/life-event/{id}/comment', {
			params: { path: { id }, header: userHeader(userId) }
		})
	)
);

export const POST = withSessionAndUuid(async (event: RequestEvent, userId, id) => {
	const message = await readMessage(event.request);
	if (message === null) return badRequest('Message must not be empty');

	return toResponse(
		await client.POST('/life-event/{id}/comment', {
			params: { path: { id }, header: userHeader(userId) },
			body: { message }
		})
	);
});

export const PATCH = withSessionAndUuid(async (event: RequestEvent, userId, id) => {
	const message = await readMessage(event.request);
	if (message === null) return badRequest('Message must not be empty');

	return toResponse(
		await client.PATCH('/life-event/{id}/comment', {
			params: { path: { id }, header: userHeader(userId) },
			body: { message }
		})
	);
});

export const DELETE = withSessionAndUuid(async (_event: RequestEvent, userId, id) =>
	toResponse(
		await client.DELETE('/life-event/{id}/comment', {
			params: { path: { id }, header: userHeader(userId) }
		})
	)
);
