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
import * as media from './[ID]/media/+server';
import * as mediaFile from '../media/[...key]/+server';
import * as upload from './[ID]/media/upload/+server';
import * as requests from '../relationship-requests/+server';
import * as request from '../relationship-request/[ID]/+server';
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
		'media DELETE': media.DELETE,
		'upload POST': upload.POST,
		'relationship requests GET': requests.GET,
		'relationship request POST': request.POST,
		'relationship request DELETE': request.DELETE,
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

describe('life event media', () => {
	const KEY = `events/${ID}/123e4567-e89b-12d3-a456-426614174000.mp4`;
	const bucket = {
		delete: vi.fn().mockResolvedValue(undefined),
		get: vi.fn().mockResolvedValue(null),
		list: vi.fn().mockResolvedValue({ objects: [{ key: KEY }], truncated: false }),
		createMultipartUpload: vi.fn().mockResolvedValue({ uploadId: 'u' })
	};
	const withBucket = (opts: Parameters<typeof makeEvent>[0]) =>
		({ ...makeEvent<object>(opts), platform: { env: { GH_MEDIA: bucket } } }) as never;
	const remove = (key: string) =>
		media.DELETE(withBucket({ params: { ID }, url: `http://localhost/?key=${key}` }));
	const start = (contentType: string) => {
		const event = withBucket({ params: { ID }, body: { contentType, size: 200_000_000 } });
		(event as { request: Request }).request.headers.set('content-type', 'application/json');
		return upload.POST(event);
	};

	beforeEach(() => Object.values(bucket).forEach((m) => m.mockClear()));

	it('may be uploaded and deleted by those who can edit the event', async () => {
		client.GET.mockResolvedValue(upstreamOk({ can_edit: true }));
		expect((await start('video/mp4')).status).toBe(201);
		expect(bucket.createMultipartUpload.mock.calls[0][0]).toMatch(`events/${ID}/`);
		expect((await start('text/html')).status).toBe(415);
		expect((await remove(KEY)).status).toBe(204);
		expect(bucket.delete).toHaveBeenCalledWith(KEY);
	});

	it('is read-only for everyone else', async () => {
		client.GET.mockResolvedValue(upstreamOk({ can_edit: false }));
		expect((await start('video/mp4')).status).toBe(403);
		expect((await remove(KEY)).status).toBe(403);
		expect(bucket.delete).not.toHaveBeenCalled();
	});

	it('cannot be deleted through another event', async () => {
		client.GET.mockResolvedValue(upstreamOk({ can_edit: true }));
		expect((await remove(KEY.replace(ID, ID.replace('6', '7')))).status).toBe(400);
	});

	it('is only shown to those who see the event', async () => {
		const get = () => mediaFile.GET(withBucket({ params: { key: KEY } }));
		client.GET.mockResolvedValue(upstreamFail({}, 404));
		expect((await get()).status).toBe(403);
		expect(bucket.get).not.toHaveBeenCalled();
		client.GET.mockResolvedValue(upstreamOk({}));
		await get();
		expect(bucket.get).toHaveBeenCalled();
	});

	it('is deleted together with the event', async () => {
		client.DELETE.mockResolvedValue(upstreamOk({ msg: 'done' }));
		await event.DELETE(withBucket({ params: { ID }, url: 'http://localhost/?version=1' }));
		expect(bucket.list).toHaveBeenCalledWith({ prefix: `events/${ID}/`, cursor: undefined });
		expect(bucket.delete).toHaveBeenCalledWith([KEY]);
	});
});
