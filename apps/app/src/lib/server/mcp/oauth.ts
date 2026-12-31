import {
	insufficientScope,
	OAuthAuthorizationServer,
	OAuthResourceServer
} from '@cloudflare/workers-oauth-provider';
import { MCP_PATH, REGISTER_PATH, TOKEN_PATH } from './paths';
import { serveMcp } from './server';

// Load this module with import() only. It needs cloudflare:workers, which Node does not have, and
// SvelteKit runs the routes in Node while building.

export const READ_SCOPE = 'family:read';
/** Only given if the person ticked its box. Clients are not told to ask for it. */
export const WRITE_SCOPE = 'family:write';

/** Stored encrypted with each token. */
export type TokenProps = { userId: number };

type Env = App.Platform['env'];

function create(origin: string) {
	const resource = `${origin}${MCP_PATH}`;
	const authorization = new OAuthAuthorizationServer<Env>({
		issuer: origin,
		resources: [resource],
		tokenEndpoint: TOKEN_PATH,
		clientRegistrationEndpoint: REGISTER_PATH,
		clientIdMetadataDocumentEnabled: true,
		scopesSupported: [READ_SCOPE, WRITE_SCOPE, 'offline_access']
	});
	const mcp = new OAuthResourceServer<Env, TokenProps>({
		resourceMetadata: {
			resource,
			authorization_servers: [origin],
			resource_name: 'Generations Heritage'
		},
		requiredScopes: [READ_SCOPE],
		validateToken: (env) => (audience, token) => authorization.validateToken(audience, token, env),
		handler: {
			fetch: async (request, _env, ctx) =>
				ctx.auth.scope.includes(READ_SCOPE)
					? serveMcp(
							request,
							{
								userId: ctx.props.userId,
								origin,
								canWrite: ctx.auth.scope.includes(WRITE_SCOPE)
							},
							ctx.auth
						)
					: insufficientScope(ctx.auth, [READ_SCOPE])
		}
	});
	return { authorization, mcp };
}

let servers: { origin: string; value: ReturnType<typeof create> } | undefined;

/** The address is fixed by the environment, so there is one pair for each running worker. */
export function oauthServers(origin: string) {
	if (servers?.origin !== origin) servers = { origin, value: create(origin) };
	return servers.value;
}
