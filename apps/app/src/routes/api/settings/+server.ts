import { client } from '$lib/api/client';
import { badRequest, readJson, toResponse, userHeader, withSession } from '$lib/server/proxy';
import type { components } from '$lib/api/api.gen';
import type { RequestEvent } from './$types';

type Changes = components['schemas']['UserSettingsChanges'];

/** Only language and theme: the privacy notice is accepted on its own page. */
export const PATCH = withSession<RequestEvent>(async (event, userId) => {
	const body = await readJson<Changes>(event.request);
	if (!body) return badRequest('Invalid JSON');
	return toResponse(
		await client.PATCH('/settings', {
			params: { header: userHeader(userId) },
			body: { language: body.language, theme: body.theme }
		})
	);
});
