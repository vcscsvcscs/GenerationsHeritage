import { error, fail, redirect } from '@sveltejs/kit';
import { client } from '$lib/api/client';
import { error_generic } from '$lib/paraglide/messages';
import { endAllConnections, endConnection, listConnections } from '$lib/server/mcp/connections';
import { MCP_PATH } from '$lib/server/mcp/paths';
import { mediaUsage } from '$lib/server/media';
import { userHeader } from '$lib/server/proxy';
import {
	deleteSessionTokenCookie,
	invalidateSession,
	invalidateUserSessions
} from '$lib/server/session';
import type { Actions, PageServerLoad } from './$types';

type Platform = Readonly<App.Platform> | undefined;

/** Null where nothing can be connected. The list is null if it could not be read. */
async function readConnections(platform: Platform, userId: number) {
	const address = `${platform?.env?.APP_ORIGIN}${MCP_PATH}`;
	try {
		const list = await listConnections(platform, userId);
		return list && { address, list };
	} catch (e) {
		console.error('Could not read the connected apps', e);
		return { address, list: null };
	}
}

export const load: PageServerLoad = async ({ locals, platform }) => {
	if (locals.session === null) redirect(302, '/login');
	const userId = locals.session.userId;
	const [storage, connections] = await Promise.all([
		readStorage(platform, userId),
		readConnections(platform, userId)
	]);
	return { storage, connections };
};

async function readStorage(platform: Platform, userId: number) {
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
		return { used, limit: person.data?.Props?.limit ?? null };
	} catch (e) {
		console.error('Could not read the used storage', e);
		return null;
	}
}

export const actions: Actions = {
	logoutEverywhere: async (event) => {
		const session = event.locals.session;
		if (session === null) redirect(303, '/login');
		const sessions = event.platform?.env?.GH_SESSIONS;
		if (!sessions) error(500, { message: 'Server configuration error' });

		// First, as it is the only one that would go unnoticed after logging out.
		try {
			await endAllConnections(event.platform, session.userId);
		} catch (e) {
			console.error('Could not end the connections of apps', e);
			return fail(500, { message: error_generic() });
		}

		// The list may not have the newest sessions yet, so this one is ended on its own too.
		await invalidateSession(session.id, sessions);
		await invalidateUserSessions(session.userId, sessions);
		deleteSessionTokenCookie(event);
		redirect(303, '/login');
	},

	disconnect: async ({ locals, platform, request }) => {
		if (locals.session === null) redirect(303, '/login');
		const id = String((await request.formData()).get('id') ?? '');
		// It becomes part of a key.
		if (!/^[\w-]{1,100}$/.test(id)) return fail(400, { message: error_generic() });
		try {
			await endConnection(platform, locals.session.userId, id);
		} catch (e) {
			console.error('Could not end the connection of an app', e);
			return fail(500, { message: error_generic() });
		}
		return { disconnected: id };
	}
};
