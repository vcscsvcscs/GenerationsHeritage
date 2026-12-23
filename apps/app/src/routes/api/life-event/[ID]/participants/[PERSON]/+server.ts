import { client } from '$lib/api/client';
import {
	badRequest,
	readJson,
	toResponse,
	userHeader,
	withSessionAndUuid
} from '$lib/server/proxy';
import type { RequestEvent } from './$types';

/** Accepts or declines an invite. */
export const PATCH = withSessionAndUuid(async (event: RequestEvent, userId, id) => {
	const person_id = Number(event.params.PERSON);
	const body = await readJson<{ accept: boolean }>(event.request);
	if (!Number.isInteger(person_id) || typeof body?.accept !== 'boolean') {
		return badRequest('Invalid answer');
	}

	return toResponse(
		await client.PATCH('/life-event/{id}/participants/{person_id}', {
			params: { path: { id, person_id }, header: userHeader(userId) },
			body
		})
	);
});

/** Withdraws an invite, or leaves the event. */
export const DELETE = withSessionAndUuid(async (event: RequestEvent, userId, id) => {
	const person_id = Number(event.params.PERSON);
	if (!Number.isInteger(person_id)) return badRequest('Invalid person');

	return toResponse(
		await client.DELETE('/life-event/{id}/participants/{person_id}', {
			params: { path: { id, person_id }, header: userHeader(userId) }
		})
	);
});
