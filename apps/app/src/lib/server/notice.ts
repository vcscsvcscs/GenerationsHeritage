import { redirect, type Handle } from '@sveltejs/kit';
import { client } from '$lib/api/client';
import { i18n } from '$lib/i18n';
import { languageTag } from '$lib/paraglide/runtime';
import { NOTICE_VERSION } from '$lib/privacy/version';
import { jsonResponse, userHeader } from '$lib/server/proxy';
import { rememberConsentPage } from '$lib/server/returnTo';
import { rememberNotice } from '$lib/server/session';

/** Pages that work without having accepted the privacy notice. */
const OPEN_ROUTES = new Set([
	'/privacy',
	'/accept-privacy',
	'/logout',
	'/login',
	'/login/google',
	'/login/google/callback',
	// Leaving with one's data must not depend on accepting a changed notice.
	'/api/account',
	'/api/account/export'
]);

/** Keeps logged in users out of the app until they accepted the current privacy notice. */
export const noticeHandle: Handle = async ({ event, resolve }) => {
	const session = event.locals.session;
	// The route id has no language prefix.
	const route = event.route.id;
	if (!session || !route || OPEN_ROUTES.has(route) || session.noticeVersion === NOTICE_VERSION) {
		return resolve(event);
	}

	let settings;
	try {
		const result = await client.GET('/settings', {
			params: { header: userHeader(session.userId) }
		});
		if (!result.response.ok) throw new Error(`status ${result.response.status}`);
		settings = result.data!;
	} catch (error) {
		// Without the db-adapter there is nothing to see anyway, so do not lock everyone out.
		console.error('Could not check the accepted privacy notice', error);
		return resolve(event);
	}

	if (settings.notice_version === NOTICE_VERSION) {
		try {
			await rememberNotice(session, NOTICE_VERSION, event.platform!.env.GH_SESSIONS);
		} catch (error) {
			// Only saves asking again, and KV refuses more than one write per second.
			console.error('Could not remember the accepted privacy notice', error);
		}
		return resolve(event);
	}

	if (route.startsWith('/api/')) {
		return jsonResponse({ msg: 'The privacy notice has to be accepted first' }, 403);
	}
	rememberConsentPage(event);
	redirect(302, i18n.resolveRoute('/accept-privacy', settings.language ?? languageTag()));
};
