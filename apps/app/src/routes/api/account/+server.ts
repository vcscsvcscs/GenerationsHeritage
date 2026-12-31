import { client } from '$lib/api/client';
import { endAllConnections } from '$lib/server/mcp/connections';
import { cleanupMediaAfterHardDelete } from '$lib/server/media';
import { jsonResponse, toResponse, userHeader, withSession } from '$lib/server/proxy';
import {
	deleteSessionTokenCookie,
	invalidateSession,
	invalidateUserSessions
} from '$lib/server/session';
import type { RequestEvent } from './$types';

/** Deletes the account, logs out everywhere, disconnects the apps, then deletes the media. */
export const DELETE = withSession<RequestEvent>(async (event, userId) => {
	const sessions = event.platform?.env?.GH_SESSIONS;
	if (!sessions) return jsonResponse({ msg: 'Server configuration error' }, 500);

	const result = await client.DELETE('/account', { params: { header: userHeader(userId) } });
	// Only the db-adapter's own answer means that it is deleted already, not any 404 on the way there.
	const gone =
		result.response.status === 404 &&
		(result.error as { msg?: string } | undefined)?.msg === 'resource not found';
	if (!result.response.ok && !gone) return toResponse(result);

	// Before the media, as a large account may run into the limit of subrequests.
	try {
		// The list may not have the newest sessions yet, so this one is ended on its own too.
		await invalidateSession(event.locals.session!.id, sessions);
		await invalidateUserSessions(userId, sessions);
	} catch (error) {
		// The account is gone either way.
		console.error('Could not end the sessions of a deleted account', error);
	}
	try {
		await endAllConnections(event.platform, userId);
	} catch (error) {
		// They read nothing without the account, and end on their own.
		console.error('Could not end the connections of a deleted account', error);
	}
	deleteSessionTokenCookie(event);

	await cleanupMediaAfterHardDelete(event.platform, 'people', userId);
	if (gone) {
		console.error(`Account ${userId} was deleted before, event and recipe media may be left over`);
	}
	for (const id of result.data?.deleted_life_events ?? []) {
		await cleanupMediaAfterHardDelete(event.platform, 'events', id);
	}
	for (const id of result.data?.deleted_recipes ?? []) {
		await cleanupMediaAfterHardDelete(event.platform, 'recipes', id);
	}

	return new Response(null, { status: 204 });
});
