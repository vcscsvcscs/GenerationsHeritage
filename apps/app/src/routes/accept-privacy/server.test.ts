import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguageTag } from '$lib/paraglide/runtime';
import { NOTICE_VERSION } from '$lib/privacy/version';

const { GET, PATCH } = vi.hoisted(() => ({ GET: vi.fn(), PATCH: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET, PATCH } }));

import { actions, load } from './+page.server';

const locals = { session: { userId: 7 } };
const submit = (form: Record<string, string>) =>
	actions.default({
		locals,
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
		await expect(load({ locals } as never)).rejects.toMatchObject(english);
	});

	it('requires the checkbox', async () => {
		expect(await submit({})).toMatchObject({ status: 400 });
		expect(PATCH).not.toHaveBeenCalled();
	});

	it('has nothing to ask of those who accepted it', async () => {
		GET.mockResolvedValue({ data: { notice_version: NOTICE_VERSION } });
		await expect(load({ locals } as never)).rejects.toMatchObject({ location: '/' });
	});
});

describe('leaving without accepting', () => {
	const answer = (managed: object) =>
		GET.mockImplementation(async (path: string) => (path === '/settings' ? { data: {} } : managed));

	it('loads the managed profiles for deleting the account', async () => {
		answer({ data: { managed: [{ id: 2 }] } });
		expect(await load({ locals } as never)).toEqual({ managed: [{ id: 2 }] });
	});

	it('says when they could not be loaded', async () => {
		answer({ error: {} });
		expect(await load({ locals } as never)).toEqual({ managed: null });
	});
});
