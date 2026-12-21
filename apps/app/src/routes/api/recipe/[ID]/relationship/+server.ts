import { redirect } from '@sveltejs/kit';
import { client } from '$lib/api/client';
import { toResponse } from '$lib/server/proxy';
import type { RequestEvent } from './$types';
import type { components } from '$lib/api/api.gen';

export async function POST(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return redirect(302, '/login');
	}

	return toResponse(
		await client.POST('/recipe/{id}/relationship', {
			params: {
				path: { id: Number(event.params.ID) },
				header: { 'X-User-ID': event.locals.session.userId }
			},
			body: (await event.request.json()) as {
				id: number;
				relationship: components['schemas']['LikesProperties'];
			}
		})
	);
}

export async function DELETE(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return redirect(302, '/login');
	}

	return toResponse(
		await client.DELETE('/recipe/{id}/relationship', {
			params: {
				path: { id: Number(event.params.ID) },
				query: { personId: Number(event.url.searchParams.get('personId')) },
				header: { 'X-User-ID': event.locals.session.userId }
			}
		})
	);
}
