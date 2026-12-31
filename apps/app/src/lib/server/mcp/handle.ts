import type { Handle } from '@sveltejs/kit';
import {
	MCP_PATH,
	mcpEnv,
	REGISTER_PATH,
	RESOURCE_METADATA_PATH,
	SERVER_METADATA_PATH,
	TOKEN_PATH
} from './paths';

const RESOURCE_PATHS = new Set([MCP_PATH, RESOURCE_METADATA_PATH]);
const AUTHORIZATION_PATHS = new Set([SERVER_METADATA_PATH, TOKEN_PATH, REGISTER_PATH]);

/** Answers what MCP clients ask for. It comes before the login, as they have tokens and no cookie. */
export const mcpHandle: Handle = async ({ event, resolve }) => {
	const path = event.url.pathname;
	const isResource = RESOURCE_PATHS.has(path);
	if (!isResource && !AUTHORIZATION_PATHS.has(path)) return resolve(event);

	const env = mcpEnv(event.platform);
	if (!env || (path === REGISTER_PATH && env.MCP_OPEN_REGISTRATION !== 'true')) {
		return new Response(null, { status: 404 });
	}

	const { oauthServers } = await import('./oauth');
	const { authorization, mcp } = oauthServers(env);
	const outer = event.platform!.context;
	// The library writes the user of the token into it, so every request gets its own.
	const context = {
		waitUntil: (promise: Promise<unknown>) => outer.waitUntil(promise),
		passThroughOnException: () => outer.passThroughOnException(),
		props: {}
	} as ExecutionContext;
	return (isResource ? mcp : authorization).fetch(event.request, env, context);
};
