import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTICE_VERSION } from '$lib/privacy/version';

const { POST, PATCH, createSession } = vi.hoisted(() => ({
	POST: vi.fn(),
	PATCH: vi.fn(),
	createSession: vi.fn(async () => ({ expiresAt: 0 }))
}));
vi.mock('$lib/api/client', () => ({ client: { POST, PATCH } }));
vi.mock('$lib/server/oauth', () => ({ google: {} }));
vi.mock('$lib/server/session', () => ({
	generateSessionToken: () => '5:token',
	createSession,
	setSessionTokenCookie: vi.fn()
}));

import { actions } from './+page.server';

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

const register = (form: Record<string, string>) =>
	actions.register({
		request: new Request('http://x', { method: 'POST', body: new URLSearchParams(form) }),
		platform: { env: { GH_SESSIONS: {} } },
		cookies: { delete: vi.fn() }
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
