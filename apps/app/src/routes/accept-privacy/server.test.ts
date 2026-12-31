import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguageTag } from '$lib/paraglide/runtime';
import { NOTICE_VERSION } from '$lib/privacy/version';

const { GET, PATCH } = vi.hoisted(() => ({ GET: vi.fn(), PATCH: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET, PATCH } }));

import { makeCookies } from '$lib/server/test-event';
import { actions, load } from './+page.server';

const locals = { session: { userId: 7 } };
const open = (cookies = makeCookies()) => load({ locals, cookies } as never);
const submit = (form: Record<string, string>, cookies = makeCookies()) =>
	actions.default({
		locals,
		cookies,
		request: new Request('http://x', { method: 'POST', body: new URLSearchParams(form) })
	} as never);

beforeEach(() => {
	vi.clearAllMocks();
	setLanguageTag('hu');
});

describe('accept the privacy notice', () => {
	it('stores the current version and goes to the app', async () => {
		PATCH.mockResolvedValue({ response: { ok: true } });

		await expect(submit({ accept_notice: 'on' })).rejects.toMatchObject({ location: '/' });
		expect(PATCH).toHaveBeenCalledWith('/settings', {
			params: { header: { 'X-User-ID': 7 } },
			body: { notice_version: NOTICE_VERSION }
		});
	});

	it('stays in English', async () => {
		setLanguageTag('en');
		PATCH.mockResolvedValue({ response: { ok: true } });
		GET.mockResolvedValue({ data: { notice_version: NOTICE_VERSION } });

		const english = { location: expect.stringMatching(/^\/en\/?$/) };
		await expect(submit({ accept_notice: 'on' })).rejects.toMatchObject(english);
		await expect(open()).rejects.toMatchObject(english);
	});

	it('returns to the consent page of an MCP client, once', async () => {
		const consent = '/authorize?client_id=a';
		PATCH.mockResolvedValue({ response: { ok: true } });
		GET.mockResolvedValue({ data: { notice_version: NOTICE_VERSION } });

		const cookies = makeCookies({ return_to: consent });
		await expect(submit({ accept_notice: 'on' }, cookies)).rejects.toMatchObject({
			location: consent
		});
		await expect(open(cookies)).rejects.toMatchObject({ location: '/' });
		await expect(open(makeCookies({ return_to: consent }))).rejects.toMatchObject({
			location: consent
		});
	});

	it('requires the checkbox', async () => {
		expect(await submit({})).toMatchObject({ status: 400 });
		expect(PATCH).not.toHaveBeenCalled();
	});

	it('has nothing to ask of those who accepted it', async () => {
		GET.mockResolvedValue({ data: { notice_version: NOTICE_VERSION } });
		await expect(open()).rejects.toMatchObject({ location: '/' });
	});
});

describe('leaving without accepting', () => {
	const answer = (managed: object) =>
		GET.mockImplementation(async (path: string) => (path === '/settings' ? { data: {} } : managed));

	it('loads the managed profiles for deleting the account', async () => {
		answer({ data: { managed: [{ id: 2 }] } });
		expect(await open()).toEqual({ managed: [{ id: 2 }] });
	});

	it('says when they could not be loaded', async () => {
		answer({ error: {} });
		expect(await open()).toEqual({ managed: null });
	});
});
