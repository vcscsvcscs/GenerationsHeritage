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

import { rememberGoogleId } from '$lib/server/registration';
import { makeCookies } from '$lib/server/test-event';
import { actions, load } from './+page.server';

const consent = '/authorize?client_id=a';

const filled = {
	first_name: 'Ann',
	last_name: 'Smith',
	email: 'ann@example.com',
	birth_date: '1990-01-01',
	biological_sex: 'female',
	mothers_first_name: 'Mary',
	mothers_last_name: 'Jones'
};

const values = new Map<string, string>();
const GH_SESSIONS = {
	get: async (key: string) => values.get(key) ?? null,
	put: async (key: string, value: string) => void values.set(key, value),
	delete: async (key: string) => void values.delete(key)
};

/** The cookies of someone who has just logged in with Google. */
async function makeNewcomer(more: Record<string, string> = {}) {
	const cookies = makeCookies(more);
	await rememberGoogleId({ cookies: cookies as never }, 'g', GH_SESSIONS as never);
	return cookies;
}

const register = async (form: Record<string, string>, cookies?: ReturnType<typeof makeCookies>) =>
	actions.register({
		request: new Request('http://x', { method: 'POST', body: new URLSearchParams(form) }),
		platform: { env: { GH_SESSIONS } },
		cookies: cookies ?? (await makeNewcomer())
	} as never);

beforeEach(() => {
	vi.clearAllMocks();
	values.clear();
});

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
		expect(createSession).toHaveBeenCalledWith('5:token', 5, GH_SESSIONS, NOTICE_VERSION);
	});

	it('returns to the consent page of an MCP client, also after a mistake in the form', async () => {
		POST.mockResolvedValue({ data: { Id: 5 }, response: { status: 200 } });
		PATCH.mockResolvedValue({ response: { ok: true } });
		const cookies = await makeNewcomer({ return_to: consent });

		expect(await register(filled, cookies)).toMatchObject({ status: 400 });
		await expect(register({ ...filled, accept_notice: 'on' }, cookies)).rejects.toMatchObject({
			location: consent
		});
		expect(cookies.jar.has('return_to')).toBe(false);
	});

	it.each<Record<string, string>>([{}, { invite_code: 'abc' }])(
		'takes the Google id from the login, and not from the form %j',
		async (more) => {
			const form = { ...filled, ...more, accept_notice: 'on', google_id: 'someone else' };
			expect(await register(form, makeCookies())).toMatchObject({ status: 400 });
			expect(POST).not.toHaveBeenCalled();
			expect(PATCH).not.toHaveBeenCalled();

			const saved = { data: { Id: 5 }, response: { status: 200, ok: true } };
			POST.mockResolvedValue(saved);
			PATCH.mockResolvedValue(saved);
			await expect(register(form)).rejects.toMatchObject({ location: '/' });
			const [, { params }] = [...POST.mock.calls, ...PATCH.mock.calls][0];
			expect(params.path).toEqual({ google_id: 'g' });
			expect(values.size).toBe(0);
		}
	);

	it('logs the new person in even when the version cannot be saved', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		POST.mockResolvedValue({ data: { Id: 5 }, response: { status: 200 } });
		PATCH.mockRejectedValue(new Error('unreachable'));

		await expect(register({ ...filled, accept_notice: 'on' })).rejects.toMatchObject({
			location: '/'
		});
		expect(createSession).toHaveBeenCalledWith('5:token', 5, GH_SESSIONS, undefined);
	});
});

describe('logging in', () => {
	const login = (more: Record<string, string> = {}) =>
		load({
			url: new URL('http://x/login/google/callback?code=c&state=s'),
			platform: { env: { GH_SESSIONS } },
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

	it('gives newcomers the form, without their Google id', async () => {
		GET.mockResolvedValue({ response: { status: 404 } });
		values.clear();
		expect(await login()).toEqual({
			props: { first_name: 'A', last_name: 'S', email: 'a@example.com' }
		});
		expect([...values.values()]).toEqual(['g']);
	});

	it('never goes to another site', async () => {
		await expect(login({ return_to: 'https://evil.example/authorize?' })).rejects.toMatchObject({
			location: '/'
		});
	});
});
