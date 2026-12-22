import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeEvent, upstreamFail, upstreamOk } from '$lib/server/test-event';

const { client } = vi.hoisted(() => ({
	client: { GET: vi.fn(), POST: vi.fn(), PUT: vi.fn(), PATCH: vi.fn(), DELETE: vi.fn() }
}));
vi.mock('$lib/api/client', () => ({ client }));

import * as event from './[ID]/+server';
import * as comment from './[ID]/comment/+server';
import * as participants from './[ID]/participants/+server';
import * as participant from './[ID]/participants/[PERSON]/+server';
import * as search from '../life-events/search/+server';
import * as invites from '../life-events/invites/+server';
import * as create from '../person/[ID]/life-events/+server';
import * as profileComment from '../comment/[ID]/+server';

type Handler = (event: never) => Promise<Response>;
const call = (handler: unknown, opts?: Parameters<typeof makeEvent>[0]) =>
	(handler as Handler)(makeEvent<never>(opts));

const ID = '6f1c1f0e-6f9b-4c57-9a59-0f3f7c8f1d11';
const header = { 'X-User-ID': 7 };

beforeEach(() => Object.values(client).forEach((m) => m.mockReset()));

describe('access', () => {
	const handlers = {
		'event GET': event.GET,
		'event PATCH': event.PATCH,
		'event DELETE': event.DELETE,
		'comment GET': comment.GET,
		'comment POST': comment.POST,
		'participants POST': participants.POST,
		'participant PATCH': participant.PATCH,
		'participant DELETE': participant.DELETE,
		'search POST': search.POST,
		'invites GET': invites.GET,
		'create POST': create.POST,
		'profile comment POST': profileComment.POST
	};

	it.each(Object.entries(handlers))('%s needs a session', async (_name, handler) => {
		const res = await call(handler, { userId: null, params: { ID, PERSON: '1' } });
		expect(res.status).toBe(401);
		expect(Object.values(client).every((m) => m.mock.calls.length === 0)).toBe(true);
	});

	it('rejects ids that are not uuids', async () => {
		expect((await call(event.GET, { params: { ID: '../person/1' } })).status).toBe(400);
	});
});

describe('life events', () => {
	it('passes the current event on when an edit conflicts', async () => {
		const conflict = { msg: 'changed', current: { version: 3 } };
		client.PATCH.mockResolvedValue(upstreamFail(conflict, 409));
		const body = { version: 2, changes: { to: null } };
		const res = await call(event.PATCH, { params: { ID }, body });
		expect(client.PATCH).toHaveBeenCalledWith('/life-event/{id}', {
			params: { path: { id: ID }, header },
			body
		});
		expect(res.status).toBe(409);
		expect(await res.json()).toEqual(conflict);
	});

	it('needs a version to delete', async () => {
		expect((await call(event.DELETE, { params: { ID } })).status).toBe(400);
		client.DELETE.mockResolvedValue(upstreamOk({ msg: 'done' }));
		await call(event.DELETE, { params: { ID }, url: 'http://localhost/?version=4' });
		expect(client.DELETE.mock.calls[0][1].params.query).toEqual({ version: 4 });
	});

	it('does not take a missing answer for a decline', async () => {
		const params = { ID, PERSON: '5' };
		expect((await call(participant.PATCH, { params, body: {} })).status).toBe(400);
		client.PATCH.mockResolvedValue(upstreamOk({}));
		expect((await call(participant.PATCH, { params, body: { accept: false } })).status).toBe(200);
	});
});

describe('profile comments', () => {
	it('returns the stored comment after posting', async () => {
		const stored = { id: 'k', message: 'Hi', is_mine: true };
		client.POST.mockResolvedValue(upstreamOk(stored));
		const res = await call(profileComment.POST, { params: { ID: '5' }, body: { message: 'Hi' } });
		expect(client.POST).toHaveBeenCalledWith('/comment/{id}', {
			params: { path: { id: 5 }, header },
			body: { message: 'Hi' }
		});
		expect(await res.json()).toEqual(stored);
	});

	it('rejects empty comments', async () => {
		const res = await call(profileComment.POST, { params: { ID: '5' }, body: { message: ' ' } });
		expect(res.status).toBe(400);
	});
});
