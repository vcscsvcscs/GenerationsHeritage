import {
	insufficientScope,
	OAuthAuthorizationServer,
	OAuthError,
	OAuthResourceServer
} from '@cloudflare/workers-oauth-provider';
import { hasEnded } from './ended';
import { MCP_PATH, REGISTER_PATH, TOKEN_PATH } from './paths';
import { serveMcp } from './server';

// Load this module with import() only. It needs cloudflare:workers, which Node does not have, and
// SvelteKit runs the routes in Node while building.

export const READ_SCOPE = 'family:read';
/** Only given if the person ticked its box. Clients are not told to ask for it. */
export const WRITE_SCOPE = 'family:write';

/** Stored encrypted with each token. */
export type TokenProps = {
	userId: number;
	/** Milliseconds. */
	connectedAt: number;
};

type Env = App.Platform['env'];

function create(origin: string, openRegistration: boolean) {
	const resource = `${origin}${MCP_PATH}`;
	const authorization = new OAuthAuthorizationServer<Env>({
		issuer: origin,
		resources: [resource],
		tokenEndpoint: TOKEN_PATH,
		// Anyone can call it, and each call writes to the store. Claude does not need it.
		...(openRegistration && { clientRegistrationEndpoint: REGISTER_PATH }),
		clientIdMetadataDocumentEnabled: true,
		scopesSupported: [READ_SCOPE, WRITE_SCOPE, 'offline_access'],
		tokenExchangeCallback: async ({ env, props, grantId }) => {
			if (await hasEnded(env.OAUTH_KV!, { ...(props as TokenProps), id: grantId })) {
				throw new OAuthError('invalid_grant', { description: 'The connection was ended' });
			}
		}
	});
	const mcp = new OAuthResourceServer<Env, TokenProps>({
		resourceMetadata: {
			resource,
			authorization_servers: [origin],
			resource_name: 'Generations Heritage'
		},
		requiredScopes: [READ_SCOPE],
		validateToken: (env) => async (audience, token) => {
			const valid = await authorization.validateToken<TokenProps>(audience, token, env);
			// Tokens are made of the user, the connection and a secret.
			const id = token.split(':').at(-2)!;
			return valid && !(await hasEnded(env.OAUTH_KV!, { ...valid.props, id })) ? valid : null;
		},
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

let servers: { key: string; value: ReturnType<typeof create> } | undefined;

/** The environment does not change, so there is one pair for each running worker. */
export function oauthServers({ APP_ORIGIN, MCP_OPEN_REGISTRATION }: Env) {
	// Ending connections also works without an address, and does not depend on it.
	const origin = APP_ORIGIN || 'https://localhost';
	const openRegistration = MCP_OPEN_REGISTRATION === 'true';
	const key = `${origin} ${openRegistration}`;
	if (servers?.key !== key) servers = { key, value: create(origin, openRegistration) };
	return servers.value;
}
