import { jsonResponse } from '$lib/server/proxy';
import { client } from '$lib/api/client';
import type { RequestEvent } from './$types';
import type { components } from '$lib/api/api.gen';

export async function POST(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return jsonResponse({ msg: 'Unauthorized' }, 401);
	}

	const response = await client.POST('/person_and_relationship/{id}', {
		params: {
			path: { id: Number(event.params.ID) },
			header: { 'X-User-ID': event.locals.session.userId }
		},
		body: (await event.request.json()) as {
			person: components['schemas']['PersonRegistration'];
			type?: 'child' | 'parent' | 'spouse' | 'sibling';
			relationship: components['schemas']['FamilyRelationship'];
		}
	});

	if (response.response.ok && response.response.status === 200) {
		return new Response(JSON.stringify(response.data), {
			status: response.response.status
		});
	} else {
		return new Response(JSON.stringify(response.error), {
			status: response.response.status
		});
	}
}
