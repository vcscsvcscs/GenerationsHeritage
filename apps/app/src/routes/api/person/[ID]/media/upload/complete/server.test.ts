import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './+server';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

const complete = vi.fn();
const resumeMultipartUpload = vi.fn();
const head = vi.fn();
const remove = vi.fn();
const KEY = 'people/1/123e4567-e89b-12d3-a456-426614174000.png';
const MB = 1024 * 1024;
const SIZE = 25 * MB;

const parts = (n: number) =>
	Array.from({ length: n }, (_, i) => ({ partNumber: i + 1, etag: `etag-${i + 1}` }));

function makeEvent(
	opts: {
		id?: string;
		session?: { userId: number } | null;
		query?: Record<string, string>;
		body?: unknown;
		contentType?: string;
	} = {}
) {
	const url = new URL('http://localhost/api/person/1/media/upload/complete');
	const query = { key: KEY, uploadId: 'upload-1', size: String(SIZE), ...opts.query };
	for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
	return {
		params: { ID: opts.id ?? '1' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		platform: { env: { GH_MEDIA: { resumeMultipartUpload, head, delete: remove } } },
		url,
		request: new Request(url, {
			method: 'POST',
			headers: { 'Content-Type': opts.contentType ?? 'application/json' },
			body:
				typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body ?? { parts: parts(3) })
		})
	} as unknown as Parameters<typeof POST>[0];
}

function object(extra: Record<string, unknown> = {}) {
	return {
		size: SIZE,
		httpMetadata: { contentType: 'image/png' },
		customMetadata: { size: String(SIZE), uploader: '1', kind: '' },
		...extra
	};
}

describe('POST /api/person/[ID]/media/upload/complete', () => {
	beforeEach(() => {
		complete.mockReset().mockResolvedValue({});
		resumeMultipartUpload.mockReset().mockReturnValue({ complete });
		head.mockReset().mockResolvedValue(object());
		remove.mockReset().mockResolvedValue(undefined);
		GET.mockReset().mockResolvedValue({ response: { ok: true, status: 200 } });
	});

	it('returns a json 401 without a session', async () => {
		const response = await POST(makeEvent({ session: null }));
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ msg: 'not authenticated' });
	});

	it('completes with the ordered parts and returns the media url', async () => {
		const response = await POST(makeEvent());

		expect(response.status).toBe(201);
		expect(await response.json()).toEqual({ url: `/api/media/${KEY}`, key: KEY });
		expect(resumeMultipartUpload).toHaveBeenCalledWith(KEY, 'upload-1');
		expect(complete).toHaveBeenCalledWith(parts(3));
		expect(head).toHaveBeenCalledWith(KEY);
		expect(remove).not.toHaveBeenCalled();
	});

	it('is denied without manage permission and does not touch R2', async () => {
		GET.mockResolvedValue({ response: { ok: false, status: 403 } });
		const key = KEY.replace('/1/', '/7/');

		expect((await POST(makeEvent({ id: '7', query: { key } }))).status).toBe(403);
		expect(complete).not.toHaveBeenCalled();
	});

	it('applies the profile picture limit to the declared size', async () => {
		const query = { kind: 'profile_picture', size: String(26 * MB) };

		expect((await POST(makeEvent({ query, body: { parts: parts(1) } }))).status).toBe(400);
		expect(complete).not.toHaveBeenCalled();
	});

	it('rejects keys of another person and malformed keys', async () => {
		const other = 'people/2/123e4567-e89b-12d3-a456-426614174000.png';
		expect((await POST(makeEvent({ query: { key: other } }))).status).toBe(400);
		expect((await POST(makeEvent({ query: { key: '../x' } }))).status).toBe(400);
		expect(complete).not.toHaveBeenCalled();
	});

	it.each([
		['not an array', { parts: 'x' }],
		['missing', {}],
		['too few', { parts: parts(2) }],
		['too many', { parts: parts(4) }],
		['unsorted', { parts: [parts(3)[1], parts(3)[0], parts(3)[2]] }],
		['duplicated', { parts: [parts(3)[0], parts(3)[0], parts(3)[2]] }],
		['out of range', { parts: [parts(3)[0], parts(3)[1], { partNumber: 4, etag: 'e' }] }],
		['non-integer number', { parts: [parts(3)[0], parts(3)[1], { partNumber: '3', etag: 'e' }] }],
		['missing etag', { parts: [parts(3)[0], parts(3)[1], { partNumber: 3 }] }],
		['empty etag', { parts: [parts(3)[0], parts(3)[1], { partNumber: 3, etag: '' }] }],
		['null entry', { parts: [parts(3)[0], parts(3)[1], null] }],
		['non-object body', 'null']
	])('rejects a bad parts list: %s', async (_name, body) => {
		const response = await POST(makeEvent({ body }));

		expect(response.status).toBe(400);
		expect(complete).not.toHaveBeenCalled();
	});

	it('rejects invalid json and a non-json content type', async () => {
		expect((await POST(makeEvent({ body: '{nope' }))).status).toBe(400);
		expect((await POST(makeEvent({ contentType: 'text/plain' }))).status).toBe(415);
	});

	it('returns 500 when R2 refuses to complete and the object does not exist', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		complete.mockRejectedValue(new Error('boom'));
		head.mockResolvedValue(null);

		expect((await POST(makeEvent())).status).toBe(500);
		expect(remove).not.toHaveBeenCalled();
	});

	it('is idempotent: a retry after a lost response verifies the existing object', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		complete.mockRejectedValue(new Error('upload does not exist'));

		const response = await POST(makeEvent());

		expect(response.status).toBe(201);
		expect(await response.json()).toEqual({ url: `/api/media/${KEY}`, key: KEY });
		expect(remove).not.toHaveBeenCalled();
	});

	it("does not treat another user's finished object as a successful retry", async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		complete.mockRejectedValue(new Error('upload does not exist'));
		head.mockResolvedValue(object({ customMetadata: { size: String(SIZE), uploader: '2' } }));

		expect((await POST(makeEvent())).status).toBe(500);
		expect(remove).not.toHaveBeenCalled();
	});

	it('still verifies (and deletes) a bad object found on a retry', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		complete.mockRejectedValue(new Error('upload does not exist'));
		head.mockResolvedValue(object({ httpMetadata: { contentType: 'text/html' } }));

		expect((await POST(makeEvent())).status).toBe(415);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('accepts etags up to 1024 characters and rejects longer ones', async () => {
		const etag = (n: number) => ({ parts: parts(3).map((p) => ({ ...p, etag: 'e'.repeat(n) })) });

		expect((await POST(makeEvent({ body: etag(1024) }))).status).toBe(201);
		expect((await POST(makeEvent({ body: etag(1025) }))).status).toBe(400);
	});

	it('returns 404 when the object is missing after completion', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		head.mockResolvedValue(null);
		expect((await POST(makeEvent())).status).toBe(404);
	});

	it('deletes and returns 413 for an oversized object', async () => {
		const size = 300 * MB + 1;
		head.mockResolvedValue(object({ size, customMetadata: { size: String(size), uploader: '1' } }));

		expect((await POST(makeEvent())).status).toBe(413);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('accepts exactly 300 MB', async () => {
		const size = 300 * MB;
		head.mockResolvedValue(object({ size, customMetadata: { size: String(size), uploader: '1' } }));

		const query = { size: String(size) };
		expect((await POST(makeEvent({ query, body: { parts: parts(30) } }))).status).toBe(201);
	});

	it('deletes an object whose size differs from the declared size', async () => {
		head.mockResolvedValue(object({ size: SIZE - 10 }));

		expect((await POST(makeEvent())).status).toBe(400);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('rejects a size on complete that implies a different part count', async () => {
		const query = { size: String(40 * MB) };

		expect((await POST(makeEvent({ query }))).status).toBe(400);
		expect(complete).not.toHaveBeenCalled();
	});

	it('deletes an upload completed by a different user than the one who started it', async () => {
		head.mockResolvedValue(object({ customMetadata: { size: String(SIZE), uploader: '2' } }));

		expect((await POST(makeEvent())).status).toBe(400);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it.each(['image/svg+xml', 'image/SVG+xml', 'image/foo+xml', 'text/html', undefined])(
		'deletes and returns 415 for content type %s',
		async (contentType) => {
			head.mockResolvedValue(object({ httpMetadata: { contentType } }));

			expect((await POST(makeEvent())).status).toBe(415);
			expect(remove).toHaveBeenCalledWith(KEY);
		}
	);

	it('deletes non-image objects that were declared as a profile_picture', async () => {
		head.mockResolvedValue(
			object({
				size: 10 * MB,
				httpMetadata: { contentType: 'video/mp4' },
				customMetadata: { size: String(10 * MB), uploader: '1', kind: 'profile_picture' }
			})
		);

		expect((await POST(makeEvent())).status).toBe(415);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('enforces the 25 MB limit for profile pictures on the assembled object', async () => {
		const size = 25 * MB + 1;
		head.mockResolvedValue(
			object({
				size,
				customMetadata: { size: String(size), uploader: '1', kind: 'profile_picture' }
			})
		);

		expect((await POST(makeEvent())).status).toBe(413);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('deletes the object and returns 500 when head() throws', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		head.mockRejectedValue(new Error('boom'));

		expect((await POST(makeEvent())).status).toBe(500);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('also tries to delete when head() returns null', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		head.mockResolvedValue(null);

		expect((await POST(makeEvent())).status).toBe(404);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('retries a failed delete once and still reports the original error', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		logged.mockClear();
		head.mockResolvedValue(object({ size: SIZE - 1 }));
		remove.mockRejectedValueOnce(new Error('r2 down')).mockResolvedValueOnce(undefined);

		expect((await POST(makeEvent())).status).toBe(400);
		expect(remove).toHaveBeenCalledTimes(2);
		expect(logged).toHaveBeenCalled();
	});

	it('gives up after two failed deletes but still logs and responds', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		logged.mockClear();
		head.mockResolvedValue(object({ size: SIZE - 1 }));
		remove.mockRejectedValue(new Error('r2 down'));

		expect((await POST(makeEvent())).status).toBe(400);
		expect(remove).toHaveBeenCalledTimes(2);
		expect(logged).toHaveBeenCalledTimes(2);
	});
});
