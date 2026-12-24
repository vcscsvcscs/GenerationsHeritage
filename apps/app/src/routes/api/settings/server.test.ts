import { describe, expect, it, vi } from 'vitest';

const { PATCH: patch, GET: get } = vi.hoisted(() => ({ PATCH: vi.fn(), GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { PATCH: patch, GET: get } }));

import { GET, PATCH } from './+server';

const call = (body: unknown, session: object | null = { userId: 7 }) =>
	PATCH({
		locals: { session },
		request: new Request('http://x', { method: 'PATCH', body: JSON.stringify(body) })
	} as never);

describe('PATCH /api/settings', () => {
	it('forwards all but the notice, as the session user', async () => {
		patch.mockResolvedValue({ data: {}, response: { ok: true, status: 200 } });

		expect((await call({ language: 'en', theme: 'dark', notice_version: 'x' })).status).toBe(200);
		expect(patch).toHaveBeenCalledWith('/settings', {
			params: { header: { 'X-User-ID': 7 } },
			body: { language: 'en', theme: 'dark' }
		});
	});

	it('forwards the health consent and the finished review', async () => {
		patch.mockResolvedValue({ data: {}, response: { ok: true, status: 200 } });

		await call({ health_consent: false, health_review: false });
		expect(patch).toHaveBeenLastCalledWith('/settings', {
			params: { header: { 'X-User-ID': 7 } },
			body: { health_consent: false, health_review: false }
		});
	});

	it('refuses visitors', async () => {
		expect((await call({}, null)).status).toBe(401);
	});
});

describe('GET /api/settings', () => {
	it('reads those of the session user, past any cache', async () => {
		get.mockResolvedValue({ data: {}, response: { ok: true, status: 200 } });

		const response = await GET({ locals: { session: { userId: 7 } } } as never);
		expect(get).toHaveBeenCalledWith('/settings', { params: { header: { 'X-User-ID': 7 } } });
		expect(response.headers.get('Cache-Control')).toBe('no-store');
	});

	it('refuses visitors', async () => {
		expect((await GET({ locals: { session: null } } as never)).status).toBe(401);
	});
});
