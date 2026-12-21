import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET, PATCH } from './+server';
import { DELETE as DELETE_REL, POST as POST_REL } from './relationship/+server';
import { GET as LIST, POST as CREATE } from '../../person/[ID]/recipes/+server';

const m = vi.hoisted(() => ({
	GET: vi.fn(),
	POST: vi.fn(),
	PATCH: vi.fn(),
	DELETE: vi.fn()
}));
vi.mock('$lib/api/client', () => ({ client: m }));

function ev(opts: { session?: { userId: number } | null; body?: unknown; url?: string } = {}) {
	return {
		params: { ID: '3' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		url: new URL(opts.url ?? 'http://localhost/x'),
		request: new Request('http://localhost/x', {
			method: 'POST',
			body: JSON.stringify(opts.body ?? {})
		})
	} as never;
}

const header = { 'X-User-ID': 1 };

beforeEach(() => {
	Object.values(m).forEach((f) => f.mockReset());
});

describe('recipe proxy routes', () => {
	it.each([
		['GET recipe', GET],
		['PATCH recipe', PATCH],
		['DELETE recipe', DELETE],
		['POST rel', POST_REL],
		['DELETE rel', DELETE_REL],
		['list', LIST],
		['create', CREATE]
	])('%s redirects to login without a session', async (_n, handler) => {
		await expect(handler(ev({ session: null }))).rejects.toMatchObject({ status: 302 });
	});

	it('GET /recipe/{id} proxies data', async () => {
		m.GET.mockResolvedValue({ response: { ok: true, status: 200 }, data: { Id: 3 } });
		const r = await GET(ev());
		expect(m.GET).toHaveBeenCalledWith('/recipe/{id}', { params: { path: { id: 3 }, header } });
		expect(await r.json()).toEqual({ Id: 3 });
	});

	it('GET /recipe/{id} passes errors through', async () => {
		m.GET.mockResolvedValue({ response: { ok: false, status: 404 }, error: { msg: 'nf' } });
		const r = await GET(ev());
		expect(r.status).toBe(404);
		expect(await r.json()).toEqual({ msg: 'nf' });
	});

	it('PATCH forwards the body', async () => {
		m.PATCH.mockResolvedValue({ response: { ok: true, status: 200 }, data: {} });
		await PATCH(ev({ body: { name: 'x' } }));
		expect(m.PATCH).toHaveBeenCalledWith('/recipe/{id}', {
			params: { path: { id: 3 }, header },
			body: { name: 'x' }
		});
	});

	it('DELETE soft-deletes and returns an empty body', async () => {
		m.DELETE.mockResolvedValue({ response: { ok: true, status: 200 } });
		const r = await DELETE(ev());
		expect(m.DELETE).toHaveBeenCalledWith('/recipe/{id}', { params: { path: { id: 3 }, header } });
		expect(r.status).toBe(200);
	});

	it('likes: POST forwards body, DELETE forwards personId', async () => {
		m.POST.mockResolvedValue({ response: { ok: true, status: 200 }, data: {} });
		await POST_REL(ev({ body: { id: 1, relationship: { favourite: true } } }));
		expect(m.POST).toHaveBeenCalledWith('/recipe/{id}/relationship', {
			params: { path: { id: 3 }, header },
			body: { id: 1, relationship: { favourite: true } }
		});

		m.DELETE.mockResolvedValue({ response: { ok: true, status: 204 } });
		await DELETE_REL(ev({ url: 'http://localhost/x?personId=9' }));
		expect(m.DELETE).toHaveBeenCalledWith('/recipe/{id}/relationship', {
			params: { path: { id: 3 }, query: { personId: 9 }, header }
		});
	});

	it('person recipes: list and create', async () => {
		m.GET.mockResolvedValue({ response: { ok: true, status: 200 }, data: { recipes: [] } });
		expect((await LIST(ev())).status).toBe(200);
		expect(m.GET).toHaveBeenCalledWith('/person/{id}/recipes', {
			params: { path: { id: 3 }, header }
		});

		m.POST.mockResolvedValue({ response: { ok: false, status: 403 }, error: { msg: 'no' } });
		const r = await CREATE(ev({ body: { name: 'Soup' } }));
		expect(m.POST).toHaveBeenCalledWith('/person/{id}/recipes', {
			params: { path: { id: 3 }, header },
			body: { name: 'Soup' }
		});
		expect(r.status).toBe(403);
	});
});
