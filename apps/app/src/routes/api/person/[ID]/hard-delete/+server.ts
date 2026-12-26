import { jsonResponse } from '$lib/server/proxy';
import { client } from '$lib/api/client';
import { cleanupMediaAfterHardDelete, json } from '$lib/server/media';
import type { RequestEvent } from './$types';

export async function DELETE(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return jsonResponse({ msg: 'Unauthorized' }, 401);
	}

	const id = Number(event.params.ID);
	if (!Number.isSafeInteger(id) || id < 0) {
		return json({ msg: 'Invalid ID' }, 400);
	}

	const response = await client.DELETE('/person/{id}/hard-delete', {
		params: {
			path: { id },
			header: { 'X-User-ID': event.locals.session.userId }
		}
	});

	if (response.response.ok) {
		await cleanupMediaAfterHardDelete(event.platform, 'people', id);
		for (const eventId of response.data?.deleted_life_events ?? []) {
			await cleanupMediaAfterHardDelete(event.platform, 'events', eventId);
		}
		for (const recipeId of response.data?.deleted_recipes ?? []) {
			await cleanupMediaAfterHardDelete(event.platform, 'recipes', recipeId);
		}
		return new Response(null, {
			status: response.response.status
		});
	} else {
		return new Response(JSON.stringify(response.error), {
			status: response.response.status
		});
	}
}
