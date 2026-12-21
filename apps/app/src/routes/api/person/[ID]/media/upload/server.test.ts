import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MEDIA_KEY_PATTERN } from '$lib/server/media';
import { DELETE, POST } from './+server';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

const createMultipartUpload = vi.fn();
const abort = vi.fn();
const resumeMultipartUpload = vi.fn();
const KEY = 'people/1/123e4567-e89b-12d3-a456-426614174000.png';
const MB = 1024 * 1024;
const PART = 10 * MB;

function makeEvent(
	opts: {
		id?: string;
		session?: { userId: number } | null;
		bucket?: unknown;
		body?: unknown;
		contentType?: string;
	} = {}
) {
	return {
		params: { ID: opts.id ?? '1' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		platform: {
			env: {
				GH_MEDIA: 'bucket' in opts ? opts.bucket : { createMultipartUpload, resumeMultipartUpload }
			}
		},
		request: new Request('http://localhost/api/person/1/media/upload', {
			method: 'POST',
			headers: { 'Content-Type': opts.contentType ?? 'application/json' },
			body: typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body ?? valid())
		})
	} as unknown as Parameters<typeof POST>[0];
}

function valid(extra: Record<string, unknown> = {}) {
	return { contentType: 'image/jpeg', size: 1000, filename: 'photo.JPG', ...extra };
}

function makeAbortEvent(
	opts: {
		id?: string;
		key?: string;
		uploadId?: string;
		session?: { userId: number } | null;
		bucket?: unknown;
	} = {}
) {
	const url = new URL('http://localhost/api/person/1/media/upload');
	url.searchParams.set('key', opts.key ?? KEY);
	url.searchParams.set('uploadId', opts.uploadId ?? 'upload-1');
	return {
		params: { ID: opts.id ?? '1' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		platform: { env: { GH_MEDIA: 'bucket' in opts ? opts.bucket : { resumeMultipartUpload } } },
		url
	} as unknown as Parameters<typeof DELETE>[0];
}

describe('POST /api/person/[ID]/media/upload', () => {
	beforeEach(() => {
		createMultipartUpload.mockReset().mockResolvedValue({ uploadId: 'upload-1' });
		abort.mockReset().mockResolvedValue(undefined);
		resumeMultipartUpload.mockReset().mockReturnValue({ abort });
		GET.mockReset().mockResolvedValue({ response: { ok: true, status: 200 } });
	});

	it('returns a json 401 without a session', async () => {
		const response = await POST(makeEvent({ session: null }));
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ msg: 'not authenticated' });
		expect(createMultipartUpload).not.toHaveBeenCalled();
	});

	it('fails when the R2 binding is missing', async () => {
		expect((await POST(makeEvent({ bucket: undefined }))).status).toBe(500);
	});

	it('starts an upload with a server-generated key and bound metadata', async () => {
		const response = await POST(makeEvent({ body: valid({ size: 25 * MB }) }));

		expect(response.status).toBe(201);
		const body = (await response.json()) as Record<string, unknown>;
		expect(body).toMatchObject({ uploadId: 'upload-1', partSize: PART, partCount: 3 });
		expect(body.key).toMatch(/^people\/1\/[0-9a-f-]{36}\.jpg$/);
		expect(body).not.toHaveProperty('url');
		expect(createMultipartUpload).toHaveBeenCalledWith(body.key, {
			httpMetadata: { contentType: 'image/jpeg' },
			customMetadata: { size: String(25 * MB), uploader: '1', kind: '' }
		});
		expect(GET).not.toHaveBeenCalled();
	});

	it('ignores a key supplied by the client', async () => {
		const response = await POST(makeEvent({ body: valid({ key: KEY }) }));

		const { key } = (await response.json()) as { key: string };
		expect(key).not.toBe(KEY);
	});

	it('records the profile_picture kind', async () => {
		await POST(makeEvent({ body: valid({ kind: 'profile_picture' }) }));

		expect(createMultipartUpload.mock.calls[0][1].customMetadata.kind).toBe('profile_picture');
	});

	it('accepts exactly 300 MB and rejects one byte more', async () => {
		expect((await POST(makeEvent({ body: valid({ size: 300 * MB }) }))).status).toBe(201);
		expect(createMultipartUpload).toHaveBeenCalledTimes(1);

		expect((await POST(makeEvent({ body: valid({ size: 300 * MB + 1 }) }))).status).toBe(413);
		expect(createMultipartUpload).toHaveBeenCalledTimes(1);
	});

	it.each([0, -5, 1.5, '10', null])('rejects the declared size %s with 400', async (size) => {
		expect((await POST(makeEvent({ body: valid({ size }) }))).status).toBe(400);
		expect(createMultipartUpload).not.toHaveBeenCalled();
	});

	it('limits profile pictures to 25 MB', async () => {
		const body = (size: number) => valid({ kind: 'profile_picture', size });
		expect((await POST(makeEvent({ body: body(25 * MB) }))).status).toBe(201);
		expect((await POST(makeEvent({ body: body(25 * MB + 1) }))).status).toBe(413);
		expect(createMultipartUpload).toHaveBeenCalledTimes(1);
	});

	it.each([
		['image/jpeg', 'jpg'],
		['image/png', 'png'],
		['video/webm', 'webm'],
		['audio/mpeg', 'mp3'],
		['IMAGE/PNG; charset=binary', 'png']
	])('derives the extension from the content type %s', async (contentType, ext) => {
		const body = valid({ contentType, filename: 'evil.html' });
		const { key } = (await (await POST(makeEvent({ body }))).json()) as { key: string };

		expect(key).toMatch(new RegExp(`^people/1/[0-9a-f-]{36}\\.${ext}$`));
		expect(MEDIA_KEY_PATTERN.test(key)).toBe(true);
		expect(createMultipartUpload.mock.calls.at(-1)?.[1].httpMetadata.contentType).toBe(
			contentType.split(';')[0].toLowerCase()
		);
	});

	it.each(['image/heic', 'image/heif', 'video/quicktime'])('rejects %s', async (contentType) => {
		expect((await POST(makeEvent({ body: valid({ contentType }) }))).status).toBe(415);
	});

	it('does not need a filename', async () => {
		const body: Record<string, unknown> = valid();
		delete body.filename;
		expect((await POST(makeEvent({ body }))).status).toBe(201);
	});

	it.each([
		'application/pdf',
		'text/html',
		'image/svg+xml',
		'image/SVG+xml',
		'IMAGE/Svg+XML; charset=utf-8',
		'image/foo+xml',
		'image/x-icon',
		'video/x-flv',
		''
	])('rejects content type "%s"', async (contentType) => {
		const response = await POST(makeEvent({ body: valid({ contentType }) }));

		expect(response.status).toBe(415);
		expect(createMultipartUpload).not.toHaveBeenCalled();
	});

	it.each(['video/mp4', 'audio/mpeg'])('rejects %s for kind=profile_picture', async (type) => {
		const response = await POST(
			makeEvent({ body: valid({ contentType: type, kind: 'profile_picture' }) })
		);

		expect(response.status).toBe(415);
		expect(createMultipartUpload).not.toHaveBeenCalled();
	});

	it('rejects an unknown kind, bad bodies and an invalid person id', async () => {
		expect((await POST(makeEvent({ body: valid({ kind: 'avatar' }) }))).status).toBe(400);
		expect((await POST(makeEvent({ body: '{nope' }))).status).toBe(400);
		expect((await POST(makeEvent({ body: 'null' }))).status).toBe(400);
		expect((await POST(makeEvent({ body: { size: 5 } }))).status).toBe(400);
		expect((await POST(makeEvent({ id: 'abc' }))).status).toBe(400);
		expect(createMultipartUpload).not.toHaveBeenCalled();
	});

	it('requires a json content type', async () => {
		expect((await POST(makeEvent({ contentType: 'text/plain' }))).status).toBe(415);
	});

	it('checks admin rights when uploading for another person', async () => {
		const response = await POST(makeEvent({ id: '7' }));

		expect(response.status).toBe(201);
		expect(GET).toHaveBeenCalledWith('/admin/{id1}/{id2}', {
			params: { path: { id1: 7, id2: 1 }, header: { 'X-User-ID': 1 } }
		});
		expect(createMultipartUpload.mock.calls[0][0]).toMatch(/^people\/7\//);
	});

	it.each([
		[401, 403],
		[403, 403],
		[404, 404],
		[500, 502]
	])('maps an /admin %i response to %i', async (adminStatus, expected) => {
		GET.mockResolvedValue({ response: { ok: false, status: adminStatus } });

		expect((await POST(makeEvent({ id: '7' }))).status).toBe(expected);
		expect(createMultipartUpload).not.toHaveBeenCalled();
	});

	it('returns 500 when R2 fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		createMultipartUpload.mockRejectedValue(new Error('boom'));

		expect((await POST(makeEvent())).status).toBe(500);
	});
});

describe('DELETE /api/person/[ID]/media/upload (abort)', () => {
	beforeEach(() => {
		abort.mockReset().mockResolvedValue(undefined);
		resumeMultipartUpload.mockReset().mockReturnValue({ abort });
		GET.mockReset().mockResolvedValue({ response: { ok: true, status: 200 } });
	});

	it('returns a json 401 without a session', async () => {
		const response = await DELETE(makeAbortEvent({ session: null }));
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ msg: 'not authenticated' });
	});

	it('aborts the multipart upload', async () => {
		const response = await DELETE(makeAbortEvent());

		expect(response.status).toBe(204);
		expect(resumeMultipartUpload).toHaveBeenCalledWith(KEY, 'upload-1');
		expect(abort).toHaveBeenCalled();
	});

	it('is denied without manage permission', async () => {
		GET.mockResolvedValue({ response: { ok: false, status: 403 } });
		const key = KEY.replace('/1/', '/7/');

		expect((await DELETE(makeAbortEvent({ id: '7', key }))).status).toBe(403);
		expect(abort).not.toHaveBeenCalled();
	});

	it('rejects keys of another person, malformed keys and upload ids', async () => {
		const other = 'people/2/123e4567-e89b-12d3-a456-426614174000.png';
		expect((await DELETE(makeAbortEvent({ key: other }))).status).toBe(400);
		expect((await DELETE(makeAbortEvent({ key: '../etc/passwd' }))).status).toBe(400);
		expect((await DELETE(makeAbortEvent({ uploadId: '' }))).status).toBe(400);
		expect((await DELETE(makeAbortEvent({ uploadId: 'a b/../' }))).status).toBe(400);
		expect(abort).not.toHaveBeenCalled();
	});

	it('returns 500 when R2 fails and when the binding is missing', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		abort.mockRejectedValue(new Error('boom'));

		expect((await DELETE(makeAbortEvent())).status).toBe(500);
		expect((await DELETE(makeAbortEvent({ bucket: undefined }))).status).toBe(500);
	});
});
