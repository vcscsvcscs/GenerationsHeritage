import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import type { OAuthResourceAuth } from '@cloudflare/workers-oauth-provider';
import { client } from '$lib/api/client';
import { userHeader } from '$lib/server/proxy';

function buildServer(userId: number): McpServer {
	const server = new McpServer({ name: 'generations-heritage', version: '0.1.0' });

	server.registerTool(
		'whoami',
		{
			title: 'Who am I',
			description: 'The id and name of the person whose account is connected.',
			annotations: { readOnlyHint: true, openWorldHint: false }
		},
		async () => {
			const { data, response } = await client.GET('/person/{id}', {
				params: { path: { id: userId }, header: userHeader(userId) }
			});
			if (!response.ok) {
				return {
					isError: true,
					content: [{ type: 'text', text: 'The profile could not be read. Try again later.' }]
				};
			}
			const me = {
				id: userId,
				first_name: data?.Props?.first_name ?? null,
				last_name: data?.Props?.last_name ?? null
			};
			return { content: [{ type: 'text', text: JSON.stringify(me) }] };
		}
	);

	return server;
}

const handler = createMcpHandler(({ authInfo }) => {
	const userId = authInfo?.extra?.userId;
	if (typeof userId !== 'number') throw new Error('MCP request without a user');
	return buildServer(userId);
});

/** Answers an MCP request. The user comes from the verified token only. */
export const serveMcp = (request: Request, userId: number, auth: OAuthResourceAuth) =>
	handler.fetch(request, {
		authInfo: {
			token: auth.token,
			clientId: auth.clientId ?? '',
			scopes: auth.scope,
			expiresAt: auth.expiresAt,
			extra: { userId }
		}
	});
