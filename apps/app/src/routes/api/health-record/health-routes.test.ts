import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeEvent, upstreamFail, upstreamOk } from '$lib/server/test-event';

const { client } = vi.hoisted(() => ({
	client: { GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), DELETE: vi.fn() }
}));
vi.mock('$lib/api/client', () => ({ client }));

import * as record from './[ID]/+server';
import * as records from '../person/[ID]/health-records/+server';
import * as audience from '../person/[ID]/health-audience/+server';
import * as create from '../condition-terms/+server';
import * as search from '../condition-terms/search/+server';
import * as names from '../condition-terms/[ID]/names/+server';
import * as family from '../family-health/+server';

type Handler = (event: never) => Promise<Response>;
const call = (handler: unknown, opts?: Parameters<typeof makeEvent>[0]) =>
	(handler as Handler)(makeEvent<never>(opts));

const ID = '6f1c1f0e-6f9b-4c57-9a59-0f3f7c8f1d11';
const header = { 'X-User-ID': 7 };

beforeEach(() => Object.values(client).forEach((m) => m.mockReset()));

const handlers = {
	'records GET': records.GET,
	'records POST': records.POST,
	'record PATCH': record.PATCH,
	'record DELETE': record.DELETE,
	'audience GET': audience.GET,
	'term POST': create.POST,
	'search POST': search.POST,
	'name POST': names.POST,
	'family GET': family.GET
};

describe('health routes', () => {
	it.each(Object.entries(handlers))('%s needs a session', async (_name, handler) => {
		const res = await call(handler, { userId: null, params: { ID } });
		expect(res.status).toBe(401);
		expect(Object.values(client).every((m) => m.mock.calls.length === 0)).toBe(true);
	});

	it('rejects ids of the wrong kind', async () => {
		expect((await call(records.GET, { params: { ID: 'x' } })).status).toBe(400);
		expect((await call(audience.GET, { params: { ID: '-1' } })).status).toBe(400);
		expect((await call(record.PATCH, { params: { ID: '12' } })).status).toBe(400);
		expect((await call(names.POST, { params: { ID: '../x' } })).status).toBe(400);
	});

	it('loads records as the session user and keeps them out of caches', async () => {
		const data = { records: [], can_edit: true };
		client.GET.mockResolvedValue(upstreamOk(data));
		const res = await call(records.GET, { params: { ID: '3' } });
		expect(client.GET).toHaveBeenCalledWith('/person/{id}/health-records', {
			params: { path: { id: 3 }, header }
		});
		expect(res.headers.get('Cache-Control')).toBe('no-store');
		expect(await res.json()).toEqual(data);
	});

	it('passes a conflict and a refusal on', async () => {
		client.PATCH.mockResolvedValue(upstreamFail({ msg: 'changed', current: {} }, 409));
		const body = { version: 1, changes: { note: null } };
		const res = await call(record.PATCH, { params: { ID }, body });
		expect(client.PATCH).toHaveBeenCalledWith('/health-record/{id}', {
			params: { path: { id: ID }, header },
			body
		});
		expect(res.status).toBe(409);
		expect(res.headers.get('Cache-Control')).toBe('no-store');

		client.POST.mockResolvedValue(upstreamFail({ msg: 'consent' }, 403));
		expect((await call(records.POST, { params: { ID: '3' }, body: {} })).status).toBe(403);
	});

	it('needs a version to delete', async () => {
		expect((await call(record.DELETE, { params: { ID } })).status).toBe(400);
		client.DELETE.mockResolvedValue(upstreamOk({ msg: 'done' }));
		await call(record.DELETE, { params: { ID }, url: 'http://localhost/?version=2' });
		expect(client.DELETE).toHaveBeenCalledWith('/health-record/{id}', {
			params: { path: { id: ID }, query: { version: 2 }, header }
		});
	});

	it('searches with the text in the body', async () => {
		expect((await call(search.POST, { body: {} })).status).toBe(400);
		client.POST.mockResolvedValue(upstreamOk({ terms: [] }));
		await call(search.POST, { body: { q: 'as', other: 1 } });
		expect(client.POST).toHaveBeenCalledWith('/condition-terms/search', {
			params: { header },
			body: { q: 'as', category: undefined }
		});
	});

	it('rejects bodies that are not json', async () => {
		for (const handler of [create.POST, names.POST, records.POST]) {
			const res = await call(handler, { params: { ID: handler === records.POST ? '3' : ID } });
			expect(res.status).toBe(400);
		}
	});

	it('reads the family patterns of the user without letting them be cached', async () => {
		client.GET.mockResolvedValue(upstreamOk({ groups: [] }));
		const res = await call(family.GET);
		expect(res.headers.get('Cache-Control')).toBe('no-store');
		expect(await res.json()).toEqual({ groups: [] });
		expect(client.GET).toHaveBeenCalledWith('/family-health', { params: { header } });

		client.GET.mockResolvedValue(upstreamFail({ msg: 'boom' }, 500));
		expect((await call(family.GET)).status).toBe(500);
	});
});
