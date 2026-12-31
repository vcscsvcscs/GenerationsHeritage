import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTICE_VERSION } from '$lib/privacy/version';

const { GET, rememberNotice } = vi.hoisted(() => ({ GET: vi.fn(), rememberNotice: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));
vi.mock('$lib/server/session', () => ({ rememberNotice }));
vi.mock('$lib/i18n', () => ({
	i18n: { resolveRoute: (path: string, lang: string) => (lang === 'en' ? `/en${path}` : path) }
}));
vi.mock('$lib/paraglide/runtime', () => ({ languageTag: () => 'hu' }));

import { noticeHandle } from './notice';
import { makeCookies } from './test-event';

const resolved = new Response('page');
const resolve = vi.fn(async () => resolved);

const run = (
	route: string | null,
	session: object | null = { userId: 7 },
	cookies = makeCookies(),
	path = '/'
) =>
	noticeHandle({
		event: {
			locals: { session },
			route: { id: route },
			url: new URL(path, 'http://x'),
			cookies,
			platform: { env: { GH_SESSIONS: {} } }
		} as never,
		resolve
	});

const settings = (data: object, ok = true) =>
	GET.mockResolvedValue({ data, response: { ok, status: ok ? 200 : 500 } });

beforeEach(() => {
	vi.clearAllMocks();
	settings({});
});

describe('noticeHandle', () => {
	it.each(['/(app)', '/(app)/map', '/(app)/settings'])(
		'sends %s to accept the notice',
		async (route) => {
			await expect(run(route)).rejects.toMatchObject({ status: 302, location: '/accept-privacy' });
			expect(resolve).not.toHaveBeenCalled();
		}
	);

	it('asks again for an older version, in the saved language', async () => {
		settings({ notice_version: '2000-01-01', language: 'en' });
		await expect(run('/(app)')).rejects.toMatchObject({ location: '/en/accept-privacy' });
	});

	it('remembers the consent page of an MCP client, and no other page', async () => {
		const cookies = makeCookies();
		await expect(run('/(app)/map', undefined, cookies, '/map?x=1')).rejects.toBeDefined();
		expect(cookies.jar.size).toBe(0);

		const consent = '/authorize?client_id=a&state=b%20c';
		await expect(run('/authorize', undefined, cookies, consent)).rejects.toMatchObject({
			location: '/accept-privacy'
		});
		expect([...cookies.jar.values()]).toEqual([consent]);
	});

	it('refuses api requests', async () => {
		const response = await run('/api/person/[ID]');
		expect(response.status).toBe(403);
		expect(resolve).not.toHaveBeenCalled();
	});

	it('lets an accepted notice through and remembers it in the session', async () => {
		settings({ notice_version: NOTICE_VERSION });
		expect(await run('/(app)')).toBe(resolved);
		expect(rememberNotice).toHaveBeenCalledWith({ userId: 7 }, NOTICE_VERSION, {});
		expect(GET).toHaveBeenCalledWith('/settings', { params: { header: { 'X-User-ID': 7 } } });
	});

	it('goes on when the session cannot be written', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		settings({ notice_version: NOTICE_VERSION });
		rememberNotice.mockRejectedValueOnce(new Error('429'));
		expect(await run('/(app)')).toBe(resolved);
	});

	it('does not ask the db-adapter once the session knows', async () => {
		expect(await run('/(app)', { userId: 7, noticeVersion: NOTICE_VERSION })).toBe(resolved);
		expect(GET).not.toHaveBeenCalled();
	});

	it.each([
		'/privacy',
		'/accept-privacy',
		'/logout',
		'/login/google/callback',
		'/api/account',
		'/api/account/export',
		null
	])('leaves %s open', async (route) => {
		expect(await run(route)).toBe(resolved);
		expect(GET).not.toHaveBeenCalled();
	});

	it('ignores logged out visitors', async () => {
		expect(await run('/(app)', null)).toBe(resolved);
		expect(GET).not.toHaveBeenCalled();
	});

	it('does not lock people out when the settings cannot be read', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		settings({}, false);
		expect(await run('/(app)')).toBe(resolved);
	});
});
