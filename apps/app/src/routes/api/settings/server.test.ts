import { describe, expect, it, vi } from 'vitest';

const { PATCH: patch } = vi.hoisted(() => ({ PATCH: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { PATCH: patch } }));

import { PATCH } from './+server';

const call = (body: unknown, session: object | null = { userId: 7 }) =>
	PATCH({
		locals: { session },
		request: new Request('http://x', { method: 'PATCH', body: JSON.stringify(body) })
	} as never);

describe('PATCH /api/settings', () => {
	it('forwards only language and theme, as the session user', async () => {
		patch.mockResolvedValue({ data: {}, response: { ok: true, status: 200 } });

		expect((await call({ language: 'en', theme: 'dark', notice_version: 'x' })).status).toBe(200);
		expect(patch).toHaveBeenCalledWith('/settings', {
			params: { header: { 'X-User-ID': 7 } },
			body: { language: 'en', theme: 'dark' }
		});
	});

	it('refuses visitors', async () => {
		expect((await call({}, null)).status).toBe(401);
	});
});
