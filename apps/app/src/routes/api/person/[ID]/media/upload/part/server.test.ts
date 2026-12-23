import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UPLOAD_PART_SIZE } from '$lib/media/mediaLimits';
import { PUT } from './+server';

const { GET, env } = vi.hoisted(() => ({ GET: vi.fn(), env: { dev: false } }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));
vi.mock('$app/environment', () => ({
	get dev() {
		return env.dev;
	}
}));

/** Stand-in for the Workers-only FixedLengthStream. */
const fixedStreams: { length: number; readable: ReadableStream; writable: WritableStream }[] = [];
class FakeFixedLengthStream {
	readable: ReadableStream;
	writable: WritableStream;
	constructor(public length: number) {
		const t = new TransformStream();
		this.readable = t.readable;
		this.writable = t.writable;
		fixedStreams.push(this);
	}
}

const uploadPart = vi.fn();
const resumeMultipartUpload = vi.fn();
const KEY = 'people/1/123e4567-e89b-12d3-a456-426614174000.png';
const MB = 1024 * 1024;
const PART = UPLOAD_PART_SIZE;

function makeEvent(
	opts: {
		id?: string;
		session?: { userId: number } | null;
		query?: Record<string, string | undefined>;
		length?: number | null;
		contentType?: string;
		bucket?: unknown;
		bodyLength?: number;
	} = {}
) {
	const query: Record<string, string | undefined> = {
		key: KEY,
		uploadId: 'upload-1',
		size: String(25 * MB),
		partNumber: '1',
		...opts.query
	};
	const url = new URL('http://localhost/api/person/1/media/upload/part');
	for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, v);
	const length = opts.length === undefined ? PART : opts.length;
	const headers = new Headers({ 'Content-Type': opts.contentType ?? 'application/octet-stream' });
	if (length !== null) headers.set('Content-Length', String(length));
	return {
		params: { ID: opts.id ?? '1' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		platform: {
			env: { GH_MEDIA: 'bucket' in opts ? opts.bucket : { resumeMultipartUpload } }
		},
		url,
		// A real Request would try to buffer a 50 MB body; only headers and a body stream matter here.
		request: {
			headers,
			body: new ReadableStream(),
			arrayBuffer: async () => new ArrayBuffer(opts.bodyLength ?? length ?? 0)
		}
	} as unknown as Parameters<typeof PUT>[0];
}

describe('PUT /api/person/[ID]/media/upload/part', () => {
	beforeEach(() => {
		env.dev = false;
		fixedStreams.length = 0;
		vi.stubGlobal('FixedLengthStream', FakeFixedLengthStream);
		uploadPart.mockReset().mockResolvedValue({ partNumber: 1, etag: 'etag-1' });
		resumeMultipartUpload.mockReset().mockReturnValue({ uploadPart });
		GET.mockReset().mockResolvedValue({ response: { ok: true, status: 200 } });
	});

	it('returns a json 401 without a session', async () => {
		const response = await PUT(makeEvent({ session: null }));
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ msg: 'not authenticated' });
	});

	it('pipes the body through a FixedLengthStream of the expected length', async () => {
		const event = makeEvent();

		const response = await PUT(event);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ partNumber: 1, etag: 'etag-1' });
		expect(resumeMultipartUpload).toHaveBeenCalledWith(KEY, 'upload-1');
		expect(fixedStreams).toHaveLength(1);
		expect(fixedStreams[0].length).toBe(PART);
		expect(uploadPart).toHaveBeenCalledWith(1, fixedStreams[0].readable);
	});

	it('buffers the body in dev, where the proxy stream has no known length', async () => {
		env.dev = true;

		expect((await PUT(makeEvent())).status).toBe(200);

		expect(fixedStreams).toHaveLength(0);
		const [number, body] = uploadPart.mock.calls[0];
		expect(number).toBe(1);
		expect((body as ArrayBuffer).byteLength).toBe(PART);
	});

	it('rejects a dev body whose real length differs from Content-Length', async () => {
		env.dev = true;

		expect((await PUT(makeEvent({ bodyLength: PART - 1 }))).status).toBe(400);
		expect(uploadPart).not.toHaveBeenCalled();
	});

	it('accepts a shorter final part and rejects a full-size one', async () => {
		const final = { partNumber: '3' };
		expect((await PUT(makeEvent({ query: final, length: 5 * MB }))).status).toBe(200);
		expect((await PUT(makeEvent({ query: final, length: PART }))).status).toBe(400);
	});

	it('accepts a final part of exactly one part size when the file divides evenly', async () => {
		const query = { size: String(2 * PART), partNumber: '2' };
		expect((await PUT(makeEvent({ query }))).status).toBe(200);
	});

	it.each([0, 5 * MB, PART + 1])('rejects Content-Length %i for a non-final part', async (n) => {
		expect((await PUT(makeEvent({ length: n }))).status).toBe(400);
		expect(uploadPart).not.toHaveBeenCalled();
	});

	it('requires a Content-Length', async () => {
		expect((await PUT(makeEvent({ length: null }))).status).toBe(411);
		expect(uploadPart).not.toHaveBeenCalled();
	});

	it.each(['0', '4', '-1', '1.5', 'abc', '', '10001', '99999999'])(
		'rejects partNumber "%s"',
		async (partNumber) => {
			expect((await PUT(makeEvent({ query: { partNumber } }))).status).toBe(400);
			expect(uploadPart).not.toHaveBeenCalled();
		}
	);

	it('rejects a missing partNumber', async () => {
		expect((await PUT(makeEvent({ query: { partNumber: undefined } }))).status).toBe(400);
	});

	it.each(['0', '-1', 'abc', String(300 * MB + 1), ''])('rejects size "%s"', async (size) => {
		expect((await PUT(makeEvent({ query: { size } }))).status).toBe(400);
		expect(uploadPart).not.toHaveBeenCalled();
	});

	it('enforces the profile picture limit from the kind query parameter', async () => {
		const query = (size: number) => ({ kind: 'profile_picture', size: String(size) });
		expect((await PUT(makeEvent({ query: query(25 * MB) }))).status).toBe(200);
		expect((await PUT(makeEvent({ query: query(25 * MB + 1) }))).status).toBe(400);
		expect((await PUT(makeEvent({ query: { kind: 'avatar' } }))).status).toBe(400);
		expect(uploadPart).toHaveBeenCalledTimes(1);
	});

	it('rejects keys of another person and malformed keys', async () => {
		const other = 'people/2/123e4567-e89b-12d3-a456-426614174000.png';
		expect((await PUT(makeEvent({ query: { key: other } }))).status).toBe(400);
		expect((await PUT(makeEvent({ query: { key: 'people/1/../2/x.png' } }))).status).toBe(400);
		expect((await PUT(makeEvent({ query: { uploadId: 'a b' } }))).status).toBe(400);
		expect(resumeMultipartUpload).not.toHaveBeenCalled();
	});

	it('requires application/octet-stream', async () => {
		expect((await PUT(makeEvent({ contentType: 'multipart/form-data' }))).status).toBe(415);
		expect(uploadPart).not.toHaveBeenCalled();
	});

	it('re-checks permission on every request', async () => {
		GET.mockResolvedValue({ response: { ok: false, status: 403 } });
		const key = KEY.replace('/1/', '/7/');

		expect((await PUT(makeEvent({ id: '7', query: { key } }))).status).toBe(403);
		expect(uploadPart).not.toHaveBeenCalled();
	});

	it('returns 500 when R2 fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		uploadPart.mockRejectedValue(new Error('boom'));

		expect((await PUT(makeEvent())).status).toBe(500);
	});

	it('fails when the R2 binding is missing', async () => {
		expect((await PUT(makeEvent({ bucket: undefined }))).status).toBe(500);
	});
});
