import { mcpEnv } from '$lib/server/mcp/paths';
import type { RequestEvent } from './$types';

// Only for trying out the sign-in. The real page, in both languages, comes in phase 1.

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const text = (message: string, status: number) => new Response(message, { status });

async function start(event: RequestEvent) {
	const env = mcpEnv(event.platform);
	if (!env) return { failed: text('Not found', 404) };
	const session = event.locals.session;
	if (session === null) return { failed: text('Log in first, then connect again.', 401) };
	const { oauthServers } = await import('$lib/server/mcp/oauth');
	return {
		oauth: oauthServers(env.APP_ORIGIN).authorization.getOAuthApi(env),
		userId: session.userId
	};
}

async function showErrors(run: () => Promise<Response>): Promise<Response> {
	const { AuthorizationError, CimdFetchError } = await import('@cloudflare/workers-oauth-provider');
	try {
		return await run();
	} catch (error) {
		if (error instanceof AuthorizationError && error.redirectTo) {
			return new Response(null, { status: 302, headers: { Location: error.redirectTo } });
		}
		if (error instanceof AuthorizationError) return text(error.description, 400);
		if (error instanceof CimdFetchError) return text('This app could not be verified.', 400);
		throw error;
	}
}

export async function GET(event: RequestEvent): Promise<Response> {
	const { failed, oauth } = await start(event);
	if (failed) return failed;

	return showErrors(async () => {
		const request = await oauth.parseAuthRequest(event.request);
		const details = await oauth.describeConsent(request);
		const { handle, headers } = await oauth.beginConsent(request);
		headers.set('Content-Type', 'text/html; charset=utf-8');
		headers.set('Cache-Control', 'no-store');
		return new Response(
			`<!doctype html>
<meta charset="utf-8">
<title>Connect an app</title>
<h1>Allow ${escape(details.clientName)} to read your family tree?</h1>
<p>${details.clientDomain ? `Published by <strong>${escape(details.clientDomain)}</strong>.` : 'Its name is not verified.'}
Access will be sent to <strong>${escape(details.redirectHost)}</strong>.</p>
${details.redirectIsLoopback ? '<p>This is a program on your computer. Continue only if you just started connecting it.</p>' : ''}
<form method="post">
<input type="hidden" name="handle" value="${escape(handle)}">
<button name="decision" value="approve">Allow</button>
<button name="decision" value="deny">Deny</button>
</form>`,
			{ headers }
		);
	});
}

export async function POST(event: RequestEvent): Promise<Response> {
	const { failed, oauth, userId } = await start(event);
	if (failed) return failed;

	return showErrors(async () => {
		const form = await event.request.formData();
		const handle = String(form.get('handle'));
		if (form.get('decision') !== 'approve') {
			const { headers } = await oauth.denyConsent(event.request, handle);
			return new Response(null, { status: 302, headers });
		}
		const { READ_SCOPE } = await import('$lib/server/mcp/oauth');
		const { request, headers } = await oauth.approveConsent(event.request, handle, {
			scope: [READ_SCOPE]
		});
		const { redirectTo } = await oauth.completeAuthorization({
			request,
			userId: String(userId),
			metadata: {},
			scope: request.scope,
			props: { userId }
		});
		headers.set('Location', redirectTo);
		return new Response(null, { status: 302, headers });
	});
}
