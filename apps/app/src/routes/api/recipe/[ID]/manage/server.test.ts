import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './+server';

const { CLIENT_GET } = vi.hoisted(() => ({ CLIENT_GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET: CLIENT_GET } }));

const ev = (session: { userId: number } | null = { userId: 1 }) =>
	({ params: { ID: '3' }, locals: { session } }) as never;

describe('GET /api/recipe/[ID]/manage', () => {
	beforeEach(() => CLIENT_GET.mockReset());

	it('redirects to login without a session', async () => {
		await expect(GET(ev(null))).rejects.toMatchObject({ status: 302 });
	});

	it('returns 204 when allowed', async () => {
		CLIENT_GET.mockResolvedValue({ response: { status: 200 } });
		expect((await GET(ev())).status).toBe(204);
	});

	it('returns the mapped denial', async () => {
		CLIENT_GET.mockResolvedValue({ response: { status: 403 } });
		expect((await GET(ev())).status).toBe(403);
	});
});
