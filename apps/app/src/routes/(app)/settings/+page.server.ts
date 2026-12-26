import { error, redirect } from '@sveltejs/kit';
import { client } from '$lib/api/client';
import { mediaUsage } from '$lib/server/media';
import { userHeader } from '$lib/server/proxy';
import {
	deleteSessionTokenCookie,
	invalidateSession,
	invalidateUserSessions
} from '$lib/server/session';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	if (locals.session === null) redirect(302, '/login');
	const userId = locals.session.userId;
	const bucket = platform?.env?.GH_MEDIA;

	try {
		if (!bucket) throw new Error('GH_MEDIA R2 bucket missing');
		const [person, used] = await Promise.all([
			client.GET('/person/{id}', {
				params: { path: { id: userId }, header: userHeader(userId) }
			}),
			mediaUsage(bucket, 'people', userId)
		]);
		if (!person.response.ok) throw new Error(`status ${person.response.status}`);
		return { storage: { used, limit: person.data?.Props?.limit ?? null } };
	} catch (e) {
		console.error('Could not read the used storage', e);
		return { storage: null };
	}
};

export const actions: Actions = {
	logoutEverywhere: async (event) => {
		const session = event.locals.session;
		if (session === null) redirect(303, '/login');
		const sessions = event.platform?.env?.GH_SESSIONS;
		if (!sessions) error(500, { message: 'Server configuration error' });

		// The list may not have the newest sessions yet, so this one is ended on its own too.
		await invalidateSession(session.id, sessions);
		await invalidateUserSessions(session.userId, sessions);
		deleteSessionTokenCookie(event);
		redirect(303, '/login');
	}
};
