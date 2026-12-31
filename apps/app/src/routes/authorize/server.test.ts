import { createHash, randomBytes } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguageTag } from '$lib/paraglide/runtime';
import { NOTICE_VERSION } from '$lib/privacy/version';
import { makeCookies } from '$lib/server/test-event';

// The OAuth and MCP libraries are the real ones. Only the store and the db-adapter are not.
const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));
vi.mock('cloudflare:workers', () => ({ WorkerEntrypoint: class {} }));

import { endAllConnections, endConnection, listConnections } from '$lib/server/mcp/connections';
import { mcpHandle } from '$lib/server/mcp/handle';
import { actions, load } from './+page.server';

const ORIGIN = 'https://app.example';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';

/** Its lists can be kept as they are, as at Cloudflare they miss what is new for a minute. */
function makeStore() {
	const values = new Map<string, string>();
	let known: string[] | null = null;
	return {
		keepListsAsNow: () => void (known = [...values.keys()]),
		get: async (key: string, options?: string | { type?: string }) => {
			const value = values.get(key) ?? null;
			const type = typeof options === 'string' ? options : options?.type;
			return value !== null && type === 'json' ? JSON.parse(value) : value;
		},
		put: async (key: string, value: string) => void values.set(key, value),
		delete: async (key: string) => void values.delete(key),
		list: async ({ prefix = '' }) => ({
			keys: (known ?? [...values.keys()])
				.filter((key) => key.startsWith(prefix))
				.map((name) => ({ name })),
			list_complete: true
		})
	};
}

let platform: object;
let clientId: string;
const verifier = randomBytes(32).toString('base64url');

/** A request of an MCP client, which has no cookies. */
async function call(path: string, init: RequestInit) {
	const url = new URL(path, ORIGIN);
	const event = { url, request: new Request(url, { method: 'POST', ...init }), platform };
	return mcpHandle({ event: event as never, resolve: async () => new Response('app') });
}

const json = (body: object, headers = {}) => ({
	headers: {
		'Content-Type': 'application/json',
		Accept: 'application/json, text/event-stream',
		...headers
	},
	body: JSON.stringify(body)
});

const consentPath = (change: Record<string, string> = {}) =>
	`/authorize?${new URLSearchParams({
		response_type: 'code',
		client_id: clientId,
		redirect_uri: CALLBACK,
		state: 'st',
		scope: 'family:read',
		resource: `${ORIGIN}/mcp`,
		code_challenge: createHash('sha256').update(verifier).digest('base64url'),
		code_challenge_method: 'S256',
		...change
	})}`;

type Browser = { userId: number | null; cookies: ReturnType<typeof makeCookies> };
const makeBrowser = (userId: number | null = 7): Browser => ({ userId, cookies: makeCookies() });

function pageEvent({ userId, cookies }: Browser, path: string, form?: Record<string, string>) {
	const url = new URL(path, ORIGIN);
	const cookie = [...cookies.jar].map(([name, value]) => `${name}=${value}`).join('; ');
	return {
		url,
		request: new Request(url, {
			headers: { cookie },
			...(form && { method: 'POST', body: new URLSearchParams(form) })
		}),
		locals: { session: userId === null ? null : { userId } },
		platform,
		cookies,
		setHeaders: vi.fn()
	};
}

type Page = { handle: string; me: { id: number } };
const open = (browser: Browser, path = consentPath()) =>
	load(pageEvent(browser, path) as never) as Promise<Page>;

/** What was thrown, a redirect, or returned, a failure. */
const answer = (browser: Browser, page: Page, decision: string, more = {}) =>
	Promise.resolve(
		actions.default(
			pageEvent(browser, consentPath(), {
				handle: page.handle,
				user: String(page.me.id),
				decision,
				...more
			}) as never
		)
	).then(
		(failed) => ({ location: '', ...failed! }),
		(thrown: { status: number; location: string }) => thrown
	);

beforeEach(async () => {
	vi.clearAllMocks();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	setLanguageTag('en');
	GET.mockImplementation(async (path: string, { params }) => ({
		data:
			path === '/settings'
				? { notice_version: NOTICE_VERSION }
				: { Props: { first_name: params.path.id === 7 ? 'Anna' : 'Béla', last_name: 'Teszt' } },
		response: { ok: true }
	}));
	platform = {
		env: {
			MCP_ENABLED: 'true',
			APP_ORIGIN: ORIGIN,
			MCP_OPEN_REGISTRATION: 'true',
			OAUTH_KV: makeStore()
		},
		context: { waitUntil: vi.fn(), passThroughOnException: vi.fn() }
	};
	const registered = await call(
		'/oauth/register',
		json({
			client_name: 'Test app',
			redirect_uris: [CALLBACK],
			token_endpoint_auth_method: 'none'
		})
	);
	clientId = ((await registered.json()) as { client_id: string }).client_id;
});

describe('the consent page', () => {
	it('shows who asks, where the access goes and whose account it is', async () => {
		expect(await open(makeBrowser())).toMatchObject({
			app: {
				name: 'Test app',
				domain: null,
				redirectHost: 'claude.ai',
				onThisDevice: false
			},
			me: { id: 7, first_name: 'Anna', last_name: 'Teszt' }
		});
	});

	it('cannot be put in a frame, and keeps its cookie from scripts', async () => {
		const browser = makeBrowser();
		const event = pageEvent(browser, consentPath());
		await load(event as never);
		expect(event.setHeaders).toHaveBeenCalledWith({
			'content-security-policy': "frame-ancestors 'none'"
		});
		expect(browser.cookies.set).toHaveBeenCalledExactlyOnceWith(
			expect.stringMatching(/^__Host-/),
			expect.any(String),
			{ path: '/', secure: true, httpOnly: true, sameSite: 'lax', maxAge: 600 }
		);
	});

	it('sends logged out people to log in, and remembers where they were', async () => {
		const browser = makeBrowser(null);
		await expect(open(browser)).rejects.toMatchObject({ location: '/en/login' });
		expect([...browser.cookies.jar.values()]).toEqual([consentPath()]);
	});

	it.each([
		['a redirect to another address', { redirect_uri: 'https://evil.example/cb' }],
		['an unknown app', { client_id: 'nobody' }]
	])('explains %s, and does not follow it', async (_name, change) => {
		const browser = makeBrowser();
		expect(await open(browser, consentPath(change))).toEqual({ problem: expect.any(String) });
		expect(browser.cookies.jar.size).toBe(0);
	});

	it('does not exist when the MCP server is turned off', async () => {
		platform = { env: {} };
		await expect(open(makeBrowser())).rejects.toMatchObject({ status: 404 });
	});
});

describe('answering', () => {
	it('gives an app that was allowed the access of this person only', async () => {
		const browser = makeBrowser();
		const allowed = await answer(browser, await open(browser), 'allow');
		const back = new URL(allowed.location);
		expect(back.origin + back.pathname).toBe(CALLBACK);
		expect(back.searchParams.get('state')).toBe('st');
		expect(browser.cookies.jar.size).toBe(0);

		const token = await call('/oauth/token', {
			body: new URLSearchParams({
				grant_type: 'authorization_code',
				code: back.searchParams.get('code')!,
				redirect_uri: CALLBACK,
				client_id: clientId,
				code_verifier: verifier
			})
		});
		const { access_token, scope } = (await token.json()) as Record<string, string>;
		expect(scope).toBe('family:read');

		const whoami = {
			jsonrpc: '2.0',
			id: 1,
			method: 'tools/call',
			params: { name: 'whoami', arguments: {} }
		};
		const used = await call('/mcp', json(whoami, { Authorization: `Bearer ${access_token}` }));
		expect(await used.text()).toContain('Anna');
		expect(GET.mock.lastCall![1].params.header).toEqual({ 'X-User-ID': 7 });

		const cookieOnly = await call('/mcp', json(whoami, { cookie: 'session=7:token' }));
		expect(cookieOnly.status).toBe(401);
	});

	it('tells the app when it was denied', async () => {
		const browser = makeBrowser();
		const denied = new URL((await answer(browser, await open(browser), 'deny')).location);
		expect(denied.origin + denied.pathname).toBe(CALLBACK);
		expect(denied.searchParams.get('error')).toBe('access_denied');
		expect(denied.searchParams.has('code')).toBe(false);
	});

	it('works once', async () => {
		const browser = makeBrowser();
		const page = await open(browser);
		const cookies = new Map(browser.cookies.jar);
		await answer(browser, page, 'allow');
		for (const [name, value] of cookies) browser.cookies.jar.set(name, value);
		expect(await answer(browser, page, 'allow')).toMatchObject({ status: 400 });
	});

	it('is refused from another browser', async () => {
		const page = await open(makeBrowser());
		expect(await answer(makeBrowser(), page, 'allow')).toMatchObject({ status: 400 });
	});

	it('is refused when someone else logged in meanwhile', async () => {
		const browser = makeBrowser();
		const page = await open(browser);
		expect(await answer({ ...browser, userId: 8 }, page, 'allow')).toMatchObject({ status: 400 });
	});

	it('asks to log in when the session ended meanwhile', async () => {
		const browser = makeBrowser();
		const page = await open(browser);
		expect(await answer({ ...browser, userId: null }, page, 'allow')).toMatchObject({
			location: '/en/login'
		});
	});
});

describe('a connection', () => {
	async function connect(userId: number, more: object = {}) {
		const browser = makeBrowser(userId);
		const { location } = await answer(browser, await open(browser), 'allow', more);
		const token = await call('/oauth/token', {
			body: new URLSearchParams({
				grant_type: 'authorization_code',
				code: new URL(location).searchParams.get('code')!,
				redirect_uri: CALLBACK,
				client_id: clientId,
				code_verifier: verifier
			})
		});
		return (await token.json()) as { access_token: string; refresh_token: string; scope: string };
	}
	const rpc = (access_token: string, method = 'tools/list', params = {}) =>
		call(
			'/mcp',
			json({ jsonrpc: '2.0', id: 1, method, params }, { Authorization: `Bearer ${access_token}` })
		);
	const list = (userId: number) => listConnections(platform as never, userId);

	it('may only change things if the box was ticked', async () => {
		const reading = await connect(7);
		expect(reading.scope).toBe('family:read');
		expect(await (await rpc(reading.access_token)).text()).not.toContain('add_relative');

		const writing = await connect(7, { write: 'on' });
		expect(writing.scope).toBe('family:read family:write');
		expect(await (await rpc(writing.access_token)).text()).toContain('add_relative');
	});

	it('is listed for its own user only', async () => {
		await connect(7);
		await connect(8, { write: 'on' });
		expect(await list(7)).toEqual([
			{
				id: expect.any(String),
				name: 'Test app',
				domain: null,
				onThisDevice: false,
				connectedAt: expect.any(Number),
				endsAt: expect.any(Number),
				canWrite: false
			}
		]);
		const [{ connectedAt, endsAt }] = (await list(7))!;
		expect((endsAt! - connectedAt) / 86400).toBeCloseTo(30, 1);
		expect(await list(8)).toMatchObject([{ canWrite: true }]);
	});

	it('ends when it is disconnected, for new and old tokens, but not by someone else', async () => {
		const { access_token, refresh_token } = await connect(7);
		const [{ id }] = (await list(7))!;

		await endConnection(platform as never, 8, id);
		expect((await rpc(access_token)).status).toBe(200);

		await endConnection(platform as never, 7, id);
		expect((await rpc(access_token)).status).toBe(401);
		const refreshed = await call('/oauth/token', {
			body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token, client_id: clientId })
		});
		expect(refreshed.status).toBe(400);
		expect(await list(7)).toEqual([]);
	});

	const refresh = (refresh_token: string) =>
		call('/oauth/token', {
			body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token, client_id: clientId })
		});
	const store = () =>
		(platform as { env: { OAUTH_KV: ReturnType<typeof makeStore> } }).env.OAUTH_KV;

	it('ends with all others even if it is too new to be listed, but can be made again', async () => {
		store().keepListsAsNow();
		const { access_token, refresh_token } = await connect(7);
		expect(await list(7)).toEqual([]);
		await endAllConnections(platform as never, 7);
		expect((await rpc(access_token)).status).toBe(401);
		expect((await refresh(refresh_token)).status).toBe(400);

		await new Promise((resolve) => setTimeout(resolve, 5));
		expect((await rpc((await connect(7)).access_token)).status).toBe(200);
	});

	it('ends when it is disconnected, also for a token too new to be listed', async () => {
		const first = await connect(7);
		const [{ id }] = (await list(7))!;
		store().keepListsAsNow();
		const second = (await (await refresh(first.refresh_token)).json()) as typeof first;
		expect((await rpc(second.access_token)).status).toBe(200);

		await endConnection(platform as never, 7, id);
		expect((await rpc(second.access_token)).status).toBe(401);
		expect((await refresh(second.refresh_token)).status).toBe(400);
	});

	it('ends with all others of the user, also while the MCP server is turned off', async () => {
		const mine = await connect(7);
		const other = await connect(8);
		const { env } = platform as { env: Record<string, unknown> };
		env.MCP_ENABLED = 'false';
		expect(await list(7)).toBeNull();
		await endAllConnections(platform as never, 7);
		env.MCP_ENABLED = 'true';
		expect((await rpc(mine.access_token)).status).toBe(401);
		expect((await rpc(other.access_token)).status).toBe(200);
	});
});
