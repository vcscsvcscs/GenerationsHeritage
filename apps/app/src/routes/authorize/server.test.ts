import { createHash, randomBytes } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguageTag } from '$lib/paraglide/runtime';
import { NOTICE_VERSION } from '$lib/privacy/version';
import { makeCookies } from '$lib/server/test-event';

// The OAuth and MCP libraries are the real ones. Only the store and the db-adapter are not.
const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));
vi.mock('cloudflare:workers', () => ({ WorkerEntrypoint: class {} }));

import { mcpHandle } from '$lib/server/mcp/handle';
import { actions, load } from './+page.server';

const ORIGIN = 'https://app.example';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';

function makeStore() {
	const values = new Map<string, string>();
	return {
		get: async (key: string, options?: string | { type?: string }) => {
			const value = values.get(key) ?? null;
			const type = typeof options === 'string' ? options : options?.type;
			return value !== null && type === 'json' ? JSON.parse(value) : value;
		},
		put: async (key: string, value: string) => void values.set(key, value),
		delete: async (key: string) => void values.delete(key),
		list: async ({ prefix = '' }) => ({
			keys: [...values.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({ name })),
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
const answer = (browser: Browser, page: Page, decision: string) =>
	Promise.resolve(
		actions.default(
			pageEvent(browser, consentPath(), {
				handle: page.handle,
				user: String(page.me.id),
				decision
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
		env: { MCP_ENABLED: 'true', APP_ORIGIN: ORIGIN, OAUTH_KV: makeStore() },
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
