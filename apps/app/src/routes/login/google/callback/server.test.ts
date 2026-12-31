import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTICE_VERSION } from '$lib/privacy/version';

const { GET, POST, PATCH, createSession } = vi.hoisted(() => ({
	GET: vi.fn(),
	POST: vi.fn(),
	PATCH: vi.fn(),
	createSession: vi.fn(async () => ({ expiresAt: 0 }))
}));
vi.mock('$lib/api/client', () => ({ client: { GET, POST, PATCH } }));
vi.mock('$lib/server/oauth', () => ({
	google: { validateAuthorizationCode: async () => ({ idToken: () => 'token' }) }
}));
vi.mock('arctic', () => ({
	decodeIdToken: () => ({ sub: 'g', family_name: 'S', given_name: 'A', email: 'a@example.com' })
}));
vi.mock('$lib/server/session', () => ({
	generateSessionToken: () => '5:token',
	createSession,
	setSessionTokenCookie: vi.fn()
}));

import { makeCookies } from '$lib/server/test-event';
import { actions, load } from './+page.server';

const consent = '/authorize?client_id=a';

const filled = {
	first_name: 'Ann',
	last_name: 'Smith',
	email: 'ann@example.com',
	google_id: 'g',
	birth_date: '1990-01-01',
	biological_sex: 'female',
	mothers_first_name: 'Mary',
	mothers_last_name: 'Jones'
};

const register = (form: Record<string, string>, cookies = makeCookies()) =>
	actions.register({
		request: new Request('http://x', { method: 'POST', body: new URLSearchParams(form) }),
		platform: { env: { GH_SESSIONS: {} } },
		cookies
	} as never);

beforeEach(() => vi.clearAllMocks());

describe('registration', () => {
	it('creates nobody without the privacy notice accepted', async () => {
		expect(await register(filled)).toMatchObject({ status: 400 });
		expect(POST).not.toHaveBeenCalled();
		expect(PATCH).not.toHaveBeenCalled();
	});

	it('stores the accepted version for the new person', async () => {
		POST.mockResolvedValue({ data: { Id: 5 }, response: { status: 200 } });
		PATCH.mockResolvedValue({ response: { ok: true } });

		await expect(register({ ...filled, accept_notice: 'on' })).rejects.toMatchObject({
			location: '/'
		});
		expect(PATCH).toHaveBeenCalledWith('/settings', {
			params: { header: { 'X-User-ID': 5 } },
			body: { notice_version: NOTICE_VERSION }
		});
		expect(createSession).toHaveBeenCalledWith('5:token', 5, {}, NOTICE_VERSION);
	});

	it('returns to the consent page of an MCP client, also after a mistake in the form', async () => {
		POST.mockResolvedValue({ data: { Id: 5 }, response: { status: 200 } });
		PATCH.mockResolvedValue({ response: { ok: true } });
		const cookies = makeCookies({ return_to: consent });

		expect(await register(filled, cookies)).toMatchObject({ status: 400 });
		await expect(register({ ...filled, accept_notice: 'on' }, cookies)).rejects.toMatchObject({
			location: consent
		});
		expect(cookies.jar.has('return_to')).toBe(false);
	});

	it('logs the new person in even when the version cannot be saved', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		POST.mockResolvedValue({ data: { Id: 5 }, response: { status: 200 } });
		PATCH.mockRejectedValue(new Error('unreachable'));

		await expect(register({ ...filled, accept_notice: 'on' })).rejects.toMatchObject({
			location: '/'
		});
		expect(createSession).toHaveBeenCalledWith('5:token', 5, {}, undefined);
	});
});

describe('logging in', () => {
	const login = (more: Record<string, string> = {}) =>
		load({
			url: new URL('http://x/login/google/callback?code=c&state=s'),
			platform: { env: { GH_SESSIONS: {} } },
			cookies: makeCookies({ google_oauth_state: 's', google_code_verifier: 'v', ...more })
		} as never);

	beforeEach(() => {
		GET.mockResolvedValue({ data: { Id: 5 }, response: { status: 200 } });
	});

	it('goes to the start page', async () => {
		await expect(login()).rejects.toMatchObject({ location: '/' });
	});

	it('returns to the consent page of an MCP client', async () => {
		await expect(login({ return_to: consent })).rejects.toMatchObject({ location: consent });
	});

	it('never goes to another site', async () => {
		await expect(login({ return_to: 'https://evil.example/authorize?' })).rejects.toMatchObject({
			location: '/'
		});
	});
});
