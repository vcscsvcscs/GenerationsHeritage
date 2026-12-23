// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Miniflare } from 'miniflare';
import { UPLOAD_PART_SIZE } from '$lib/media/mediaLimits';
import { POST as init } from './+server';
import { PUT as putPart } from './part/+server';
import { POST as complete } from './complete/+server';

// Real R2 semantics (minimum part size, multipart bookkeeping, customMetadata carry-over)
// from miniflare's R2 simulator. The user manages their own profile, so no admin call is made.
vi.mock('$lib/api/client', () => ({ client: { GET: vi.fn() } }));
// Miniflare's bucket proxy gives Node streams without a known length, i.e. the dev code path.
vi.mock('$app/environment', () => ({ dev: true }));

let mf: Miniflare;
let bucket: R2Bucket;

beforeAll(async () => {
	mf = new Miniflare({
		modules: true,
		script: 'export default { fetch() { return new Response(null); } }',
		r2Buckets: ['GH_MEDIA']
	});
	bucket = (await mf.getR2Bucket('GH_MEDIA')) as unknown as R2Bucket;
}, 30_000);

afterAll(async () => {
	await mf?.dispose();
});

const event = (path: string, init: RequestInit, query: Record<string, string> = {}) => {
	const url = new URL(`http://localhost/api/person/1/media/upload${path}`);
	for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
	return {
		params: { ID: '1' },
		locals: { session: { userId: 1 } },
		platform: { env: { GH_MEDIA: bucket } },
		url,
		request: new Request(url, init)
	} as never;
};

describe('chunked upload against a real R2 simulator', () => {
	it('runs init, parts and complete, and stores a verified object', async () => {
		const size = UPLOAD_PART_SIZE + 3;
		const started = await init(
			event('', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ contentType: 'image/png', size })
			})
		);
		expect(started.status).toBe(201);
		const { key, uploadId, partSize, partCount } = (await started.json()) as {
			key: string;
			uploadId: string;
			partSize: number;
			partCount: number;
		};
		expect(partCount).toBe(2);

		const query = { key, uploadId, size: String(size) };
		const parts: { partNumber: number; etag: string }[] = [];
		for (let n = 1; n <= partCount; n++) {
			const body = new Uint8Array(n === 1 ? partSize : 3).fill(n);
			const response = await putPart(
				event(
					'/part',
					{
						method: 'PUT',
						headers: {
							'Content-Type': 'application/octet-stream',
							'Content-Length': String(body.length)
						},
						body
					},
					{ ...query, partNumber: String(n) }
				)
			);
			expect(response.status).toBe(200);
			parts.push((await response.json()) as { partNumber: number; etag: string });
		}

		const completeEvent = () =>
			event(
				'/complete',
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ parts })
				},
				query
			);
		const done = await complete(completeEvent());
		expect(done.status).toBe(201);
		expect(await done.json()).toEqual({ url: `/api/media/${key}`, key });

		const head = await bucket.head(key);
		expect(head?.size).toBe(size);
		expect(head?.httpMetadata?.contentType).toBe('image/png');
		expect(head?.customMetadata).toMatchObject({ uploader: '1', size: String(size) });

		// A retry after a lost response is idempotent.
		vi.spyOn(console, 'error').mockImplementation(() => {});
		expect((await complete(completeEvent())).status).toBe(201);
		expect(await bucket.head(key)).not.toBeNull();
	}, 60_000);

	it('deletes an object whose parts do not add up to the declared size', async () => {
		const declared = UPLOAD_PART_SIZE + 3;
		const started = await init(
			event('', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ contentType: 'image/png', size: declared })
			})
		);
		const { key, uploadId } = (await started.json()) as { key: string; uploadId: string };
		const query = { key, uploadId, size: String(declared) };
		const upload = bucket.resumeMultipartUpload(key, uploadId);
		// Bypass the part endpoint to simulate a client that sends other bytes than declared.
		const first = await upload.uploadPart(1, new Uint8Array(UPLOAD_PART_SIZE));
		const second = await upload.uploadPart(2, new Uint8Array(1));

		const response = await complete(
			event(
				'/complete',
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ parts: [first, second] })
				},
				query
			)
		);

		expect(response.status).toBe(400);
		expect(await bucket.head(key)).toBeNull();
	}, 60_000);
});
