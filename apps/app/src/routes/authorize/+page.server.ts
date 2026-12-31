import { error, fail, redirect } from '@sveltejs/kit';
import { client } from '$lib/api/client';
import { i18n } from '$lib/i18n';
import {
	connect_choose_again,
	connect_not_valid,
	connect_not_verified,
	error_generic
} from '$lib/paraglide/messages';
import { languageTag } from '$lib/paraglide/runtime';
import { mcpEnv } from '$lib/server/mcp/paths';
import { userHeader } from '$lib/server/proxy';
import { rememberConsentPage } from '$lib/server/returnTo';
import type { ConsentDescription } from '@cloudflare/workers-oauth-provider';
import type { ClientInfo } from '$lib/server/mcp/connections';
import type { RequestEvent } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

// The library needs the page to be loaded and sent by the browser itself.
export const csr = false;

/** Apps choose their name themselves, and a long one could look like a text of this page. */
const MAX_NAME_LENGTH = 60;

const clientInfo = (app: ConsentDescription): ClientInfo => ({
	name: app.clientName.slice(0, MAX_NAME_LENGTH),
	domain: app.clientDomain ?? null,
	onThisDevice: app.redirectIsLoopback
});

async function start(event: RequestEvent) {
	const env = mcpEnv(event.platform);
	if (!env) error(404, 'Not Found');
	if (event.locals.session === null) {
		rememberConsentPage(event);
		redirect(303, i18n.resolveRoute('/login', languageTag()));
	}
	const { oauthServers, READ_SCOPE, WRITE_SCOPE } = await import('$lib/server/mcp/oauth');
	return {
		oauth: oauthServers(env).authorization.getOAuthApi(env),
		READ_SCOPE,
		WRITE_SCOPE,
		userId: event.locals.session.userId
	};
}

/**
 * Tells the app what is wrong with its request, or the person when the app cannot be trusted. Not with
 * error(), as error pages always run scripts, which would turn them Hungarian.
 */
async function explainErrors<T>(run: () => Promise<T>): Promise<T | { problem: string }> {
	const { AuthorizationError, CimdFetchError } = await import('@cloudflare/workers-oauth-provider');
	try {
		return await run();
	} catch (e) {
		if (e instanceof AuthorizationError) {
			if (e.redirectTo) redirect(303, e.redirectTo);
			return { problem: connect_not_valid() };
		}
		if (e instanceof CimdFetchError) return { problem: connect_not_verified() };
		throw e;
	}
}

/** The library answers with headers, of which SvelteKit wants the cookies one by one. */
function passOn(event: RequestEvent, headers: Headers) {
	for (const cookie of headers.getSetCookie()) {
		const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
		event.cookies.set(name, value, {
			path: '/',
			secure: true,
			httpOnly: true,
			sameSite: 'lax',
			maxAge: Number(/max-age=(\d+)/i.exec(cookie)?.[1] ?? 0)
		});
	}
	for (const [name, value] of headers) {
		if (name !== 'set-cookie') event.setHeaders({ [name]: value });
	}
}

export const load: PageServerLoad = async (event) => {
	const { oauth, userId } = await start(event);

	const started = await explainErrors(async () => {
		const request = await oauth.parseAuthRequest(event.request);
		return {
			app: await oauth.describeConsent(request),
			consent: await oauth.beginConsent(request)
		};
	});
	if ('problem' in started) return started;
	const { app, consent } = started;
	passOn(event, consent.headers);

	const me = await client.GET('/person/{id}', {
		params: { path: { id: userId }, header: userHeader(userId) }
	});
	if (!me.response.ok) error(502, error_generic());

	return {
		handle: consent.handle,
		app: { ...clientInfo(app), redirectHost: app.redirectHost },
		me: {
			id: userId,
			first_name: me.data?.Props?.first_name,
			last_name: me.data?.Props?.last_name
		}
	};
};

export const actions: Actions = {
	default: async (event) => {
		const { oauth, READ_SCOPE, WRITE_SCOPE, userId } = await start(event);
		const form = await event.request.formData();
		const handle = String(form.get('handle'));
		// Someone else may have logged in since the page was opened.
		if (form.get('user') !== String(userId)) return fail(400, { message: connect_choose_again() });

		const answered = await explainErrors(async () => {
			if (form.get('decision') !== 'allow') return oauth.denyConsent(event.request, handle);

			const scope = form.get('write') === 'on' ? [READ_SCOPE, WRITE_SCOPE] : [READ_SCOPE];
			const { request, headers } = await oauth.approveConsent(event.request, handle, { scope });
			const connectedAt = Date.now();
			const { redirectTo } = await oauth.completeAuthorization({
				request,
				userId: String(userId),
				metadata: { ...clientInfo(await oauth.describeConsent(request)), connectedAt },
				scope: request.scope,
				props: { userId, connectedAt }
			});
			return { redirectTo, headers };
		});
		// The page was open too long, or used already. It is shown again with a new handle.
		if ('problem' in answered) return fail(400, { message: connect_choose_again() });
		const { redirectTo, headers } = answered;
		headers.delete('location');
		passOn(event, headers);
		redirect(303, redirectTo);
	}
};
