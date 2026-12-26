import { client } from '$lib/api/client';
import { mediaObjects } from '$lib/server/media';
import { jsonResponse, toResponse, userHeader, withSession } from '$lib/server/proxy';
import type { RequestEvent } from './$types';

/** The own data as a file to download, with links to the own media. */
export const GET = withSession<RequestEvent>(async (event, userId) => {
	const bucket = event.platform?.env?.GH_MEDIA;
	if (!bucket) return jsonResponse({ msg: 'Server configuration error' }, 500);

	const result = await client.GET('/account/export', {
		params: { header: userHeader(userId) }
	});
	if (!result.data) return toResponse(result);

	const media = (await mediaObjects(bucket, 'people', userId)).map(
		({ key }) => new URL(`/api/media/${key}`, event.url).href
	);

	return new Response(JSON.stringify({ ...result.data, media }, null, '\t'), {
		headers: {
			'Content-Type': 'application/json; charset=utf-8',
			'Content-Disposition': 'attachment; filename="generations-heritage-data.json"',
			'Cache-Control': 'no-store'
		}
	});
});
