import { beforeEach, describe, expect, it, vi } from 'vitest';

const { GET: upstream } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET: upstream } }));

import { GET } from './+server';

const list = vi.fn();

const run = (session: object | null = { userId: 7 }) =>
	GET({
		locals: { session },
		platform: { env: { GH_MEDIA: { list } } },
		url: new URL('https://example.com/api/account/export')
	} as never);

beforeEach(() => vi.clearAllMocks());

describe('GET /api/account/export', () => {
	it('downloads the data with links to the own media', async () => {
		upstream.mockResolvedValue({
			data: { format_version: 1 },
			response: new Response(null, { status: 200 })
		});
		list.mockResolvedValue({ objects: [{ key: 'people/7/a.png' }], truncated: false });

		const response = await run();

		expect(upstream).toHaveBeenCalledWith('/account/export', {
			params: { header: { 'X-User-ID': 7 } }
		});
		expect(list).toHaveBeenCalledWith({ prefix: 'people/7/', cursor: undefined });
		expect(response.headers.get('content-disposition')).toMatch(/^attachment; filename=/);
		expect(response.headers.get('cache-control')).toBe('no-store');
		expect(await response.json()).toEqual({
			format_version: 1,
			media: ['https://example.com/api/media/people/7/a.png']
		});
	});

	it('passes on errors', async () => {
		upstream.mockResolvedValue({
			error: { msg: 'no' },
			response: new Response(null, { status: 404 })
		});

		expect((await run()).status).toBe(404);
		expect(list).not.toHaveBeenCalled();
	});

	it('needs a session', async () => {
		expect((await run(null)).status).toBe(401);
		expect(upstream).not.toHaveBeenCalled();
	});
});
