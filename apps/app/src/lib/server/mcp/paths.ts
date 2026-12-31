/** Where MCP clients find the tools. It is also what their tokens are issued for. */
export const MCP_PATH = '/mcp';
export const TOKEN_PATH = '/oauth/token';
export const REGISTER_PATH = '/oauth/register';
export const RESOURCE_METADATA_PATH = `/.well-known/oauth-protected-resource${MCP_PATH}`;
export const SERVER_METADATA_PATH = '/.well-known/oauth-authorization-server';

type McpEnv = App.Platform['env'] & { APP_ORIGIN: string; OAUTH_KV: KVNamespace };

/** The settings of the MCP server, or null where it is turned off. */
export function mcpEnv(platform: Readonly<App.Platform> | undefined): McpEnv | null {
	const env = platform?.env;
	return env?.MCP_ENABLED === 'true' && env.APP_ORIGIN && env.OAUTH_KV ? (env as McpEnv) : null;
}
