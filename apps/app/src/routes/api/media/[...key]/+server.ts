import { jsonResponse } from '$lib/server/proxy';
import { client } from '$lib/api/client';
import { parseMediaKey } from '$lib/server/media';
import { canViewEvent } from '$lib/server/eventAccess';
import { canViewRecipe } from '$lib/server/recipeAccess';
import type { RequestEvent } from './$types';

function byteRange(range: R2Range, size: number): [number, number] {
	if ('suffix' in range) {
		return [Math.max(size - range.suffix, 0), size - 1];
	}
	const start = range.offset ?? 0;
	return [start, range.length === undefined ? size - 1 : start + range.length - 1];
}

export async function GET(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return jsonResponse({ msg: 'Unauthorized' }, 401);
	}

	const bucket = event.platform?.env?.GH_MEDIA;
	if (!bucket) {
		return new Response('Server configuration error. GH_MEDIA R2 bucket missing', {
			status: 500
		});
	}

	const parsed = parseMediaKey(event.params.key);
	if (!parsed) {
		return new Response(null, { status: 404 });
	}

	const userId = event.locals.session.userId;
	if (parsed.scope === 'people') {
		if (parsed.id !== userId) {
			const person = await client.GET('/person/{id}', {
				params: {
					path: { id: Number(parsed.id) },
					header: { 'X-User-ID': userId }
				}
			});
			// Those who only get the base profile may load nothing but the profile picture.
			const hidden =
				person.data?.Restricted &&
				person.data.Props?.profile_picture !== `/api/media/${event.params.key}`;
			if (!person.response.ok || hidden) {
				return new Response(null, { status: 403 });
			}
		}
	} else if (
		!(parsed.scope === 'events'
			? await canViewEvent(String(parsed.id), userId)
			: await canViewRecipe(Number(parsed.id), userId))
	) {
		return new Response(null, { status: 403 });
	}

	const object = await bucket.get(event.params.key, { range: event.request.headers });
	if (object === null) {
		return new Response(null, { status: 404 });
	}

	const headers = new Headers({
		'Cache-Control': 'private, max-age=31536000, immutable',
		'Accept-Ranges': 'bytes',
		'X-Content-Type-Options': 'nosniff',
		'Content-Security-Policy': "default-src 'none'; sandbox",
		ETag: object.httpEtag
	});
	object.writeHttpMetadata(headers);

	if (object.range) {
		const [start, end] = byteRange(object.range, object.size);
		headers.set('Content-Range', `bytes ${start}-${end}/${object.size}`);
		headers.set('Content-Length', String(end - start + 1));
		return new Response(object.body, { status: 206, headers });
	}

	headers.set('Content-Length', String(object.size));
	return new Response(object.body, { headers });
}
