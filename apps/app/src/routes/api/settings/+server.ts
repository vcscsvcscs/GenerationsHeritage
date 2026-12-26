import { client } from '$lib/api/client';
import {
	badRequest,
	noStore,
	readJson,
	toResponse,
	userHeader,
	withSession
} from '$lib/server/proxy';
import type { components } from '$lib/api/api.gen';
import type { RequestEvent } from './$types';

type Changes = components['schemas']['UserSettingsChanges'];

export const GET = withSession<RequestEvent>(async (_event, userId) =>
	noStore(toResponse(await client.GET('/settings', { params: { header: userHeader(userId) } })))
);

/** The privacy notice is not among these: it is accepted on its own page. */
export const PATCH = withSession<RequestEvent>(async (event, userId) => {
	const body = await readJson<Changes>(event.request);
	if (!body) return badRequest('Invalid JSON');
	return toResponse(
		await client.PATCH('/settings', {
			params: { header: userHeader(userId) },
			body: {
				language: body.language,
				theme: body.theme,
				health_consent: body.health_consent,
				health_review: body.health_review
			}
		})
	);
});
