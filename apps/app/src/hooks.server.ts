import type { Handle } from '@sveltejs/kit';
import { themes } from '$lib/themes';
import {
	validateSessionToken,
	setSessionTokenCookie,
	deleteSessionTokenCookie
} from '$lib/server/session';
import { languageHandle } from '$lib/server/language';
import { mcpHandle } from '$lib/server/mcp/handle';
import { consentLanguageHandle } from '$lib/server/mcp/language';
import { originHandle } from '$lib/server/mcp/origin';
import { noticeHandle } from '$lib/server/notice';
import { noStore } from '$lib/server/proxy';
import { sequence } from '@sveltejs/kit/hooks';

const authHandle: Handle = async ({ event, resolve }) => {
	const token = event.cookies.get('session') ?? null;
	if (token === null) {
		event.locals.session = null;
		return resolve(event);
	}

	if (!event.platform || !event.platform.env || !event.platform.env.GH_SESSIONS) {
		return new Response('Server configuration error. GH_SESSIONS KeyValue store missing', {
			status: 500
		});
	}

	const session = await validateSessionToken(token, event.platform.env.GH_SESSIONS);
	if (session !== null) {
		setSessionTokenCookie(event, token, session.expiresAt);
	} else {
		console.error('Session token is invalid');
		deleteSessionTokenCookie(event);
	}

	event.locals.session = session;
	const response = await resolve(event);
	// Otherwise Back shows the page again after logging out.
	if (session !== null && response.headers.get('content-type')?.startsWith('text/html')) {
		noStore(response);
	}
	return response;
};

const themeHandler: Handle = async ({ event, resolve }) => {
	const theme = event.cookies.get('theme');

	if (!theme || !themes.includes(theme)) {
		return await resolve(event);
	}

	return await resolve(event, {
		transformPageChunk: ({ html }) => {
			return html.replace('data-theme=""', `data-theme="${theme}"`);
		}
	});
};

export const handle: Handle = sequence(
	originHandle,
	mcpHandle,
	languageHandle,
	authHandle,
	consentLanguageHandle,
	noticeHandle,
	themeHandler
);
