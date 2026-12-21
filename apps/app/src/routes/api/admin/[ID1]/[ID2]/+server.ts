import { jsonResponse } from '$lib/server/proxy';
import { client } from '$lib/api/client';
import type { RequestEvent } from './$types';

export async function GET(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return jsonResponse({ msg: 'Unauthorized' }, 401);
	}

	const response = await client.GET('/admin/{id1}/{id2}', {
		params: {
			path: { id1: Number(event.params.ID1), id2: Number(event.params.ID2) },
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

export async function POST(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return jsonResponse({ msg: 'Unauthorized' }, 401);
	}

	const response = await client.POST('/admin/{id1}/{id2}', {
		params: {
			path: { id1: Number(event.params.ID1), id2: Number(event.params.ID2) },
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

export async function DELETE(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return jsonResponse({ msg: 'Unauthorized' }, 401);
	}

	const response = await client.DELETE('/admin/{id1}/{id2}', {
		params: {
			path: { id1: Number(event.params.ID1), id2: Number(event.params.ID2) },
			header: { 'X-User-ID': event.locals.session.userId }
		}
	});

	if (response.response.ok) {
		return new Response(null, {
			status: response.response.status
		});
	} else {
		return new Response(JSON.stringify(response.error), {
			status: response.response.status
		});
	}
}
