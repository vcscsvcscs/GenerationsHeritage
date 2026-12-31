import type { RequestEvent } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mcpHandle } from './handle';

const mcp = { fetch: vi.fn() };
const authorization = { fetch: vi.fn() };
vi.mock('./oauth', () => ({ oauthServers: () => ({ mcp, authorization }) }));

const ON = {
	MCP_ENABLED: 'true',
	APP_ORIGIN: 'https://app.example',
	OAUTH_KV: {},
	MCP_OPEN_REGISTRATION: 'true'
};
const PATHS = [
	'/mcp',
	'/.well-known/oauth-protected-resource/mcp',
	'/.well-known/oauth-authorization-server',
	'/oauth/token',
	'/oauth/register'
];

async function get(path: string, env: object = ON) {
	const url = new URL(`https://app.example${path}`);
	const context = { waitUntil: vi.fn(), passThroughOnException: vi.fn() };
	const event = { url, request: new Request(url), platform: { env, context } };
	const resolve = vi.fn(async () => new Response('app'));
	const response = await mcpHandle({ event: event as unknown as RequestEvent, resolve });
	return { response, resolve, context };
}

describe('mcpHandle', () => {
	beforeEach(() => {
		mcp.fetch.mockReset().mockImplementation(async () => new Response('mcp'));
		authorization.fetch.mockReset().mockImplementation(async () => new Response('authorization'));
	});

	it('leaves everything else to the app', async () => {
		for (const path of ['/', '/login', '/authorize', '/mcp-other', '/mcp/more', '/api/person/1']) {
			expect(await (await get(path)).response.text()).toBe('app');
		}
	});

	it('sends each path to the part that answers it', async () => {
		const answers = [];
		for (const path of PATHS) answers.push(await (await get(path)).response.text());
		expect(answers).toEqual(['mcp', 'mcp', 'authorization', 'authorization', 'authorization']);
	});

	it.each([
		['not turned on', { ...ON, MCP_ENABLED: undefined }],
		['turned off', { ...ON, MCP_ENABLED: 'false' }],
		['without an address', { ...ON, APP_ORIGIN: '' }],
		['without a store', { ...ON, OAUTH_KV: undefined }]
	])('does not exist when %s', async (_name, env) => {
		for (const path of PATHS) {
			const { response, resolve } = await get(path, env);
			expect(response.status).toBe(404);
			expect(resolve).not.toHaveBeenCalled();
		}
		expect(mcp.fetch).not.toHaveBeenCalled();
	});

	it('lets nobody register an app unless that is turned on', async () => {
		const env = { ...ON, MCP_OPEN_REGISTRATION: undefined };
		expect((await get('/oauth/register', env)).response.status).toBe(404);
		expect(authorization.fetch).not.toHaveBeenCalled();
		expect((await get('/oauth/token', env)).response.status).toBe(200);
	});

	it('gives every request its own context', async () => {
		const { context } = await get('/mcp');
		await get('/mcp');
		const [first, second] = mcp.fetch.mock.calls.map((call) => call[2]);
		expect(first).not.toBe(second);
		expect(first).not.toBe(context);
		first.waitUntil(Promise.resolve());
		expect(context.waitUntil).toHaveBeenCalledOnce();
	});
});
