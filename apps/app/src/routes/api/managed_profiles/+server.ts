import { jsonResponse } from '$lib/server/proxy';
import { client } from '$lib/api/client';
import type { RequestEvent } from './$types';

export async function GET(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return jsonResponse({ msg: 'Unauthorized' }, 401);
	}

	const response = await client.GET('/managed_profiles', {
		params: {
			header: { 'X-User-ID': event.locals.session.userId }
		}
	});

	if (response.response.ok) {
		return new Response(JSON.stringify(response.data), {
			status: response.response.status
		});
	} else {
		return new Response(JSON.stringify(response.error), {
			status: response.response.status
		});
	}
}
