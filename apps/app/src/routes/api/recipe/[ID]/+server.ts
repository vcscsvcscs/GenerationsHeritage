import { redirect } from '@sveltejs/kit';
import { client } from '$lib/api/client';
import { toResponse } from '$lib/server/proxy';
import type { RequestEvent } from './$types';
import type { components } from '$lib/api/api.gen';

export async function GET(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return redirect(302, '/login');
	}

	return toResponse(
		await client.GET('/recipe/{id}', {
			params: {
				path: { id: Number(event.params.ID) },
				header: { 'X-User-ID': event.locals.session.userId }
			}
		})
	);
}

export async function PATCH(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return redirect(302, '/login');
	}

	return toResponse(
		await client.PATCH('/recipe/{id}', {
			params: {
				path: { id: Number(event.params.ID) },
				header: { 'X-User-ID': event.locals.session.userId }
			},
			body: (await event.request.json()) as components['schemas']['RecipeProperties']
		})
	);
}

export async function DELETE(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return redirect(302, '/login');
	}

	return toResponse(
		await client.DELETE('/recipe/{id}', {
			params: {
				path: { id: Number(event.params.ID) },
				header: { 'X-User-ID': event.locals.session.userId }
			}
		})
	);
}
