import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PUT } from './+server';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));
// Run the buffered (vite dev) path, which works without the Workers-only FixedLengthStream.
vi.mock('$app/environment', () => ({ dev: true }));

const uploadPart = vi.fn();
const resumeMultipartUpload = vi.fn();
const KEY = 'recipes/5/123e4567-e89b-12d3-a456-426614174000.png';

function makeEvent(
	opts: {
		id?: string;
		key?: string;
		partNumber?: string;
		session?: { userId: number } | null;
		length?: number;
		size?: string;
	} = {}
) {
	const length = opts.length ?? 100;
	const url = new URL('http://localhost/api/recipe/5/media/upload/part');
	url.searchParams.set('key', opts.key ?? KEY);
	url.searchParams.set('uploadId', 'upload-1');
	url.searchParams.set('size', opts.size ?? '100');
	url.searchParams.set('partNumber', opts.partNumber ?? '1');
	return {
		params: { ID: opts.id ?? '5' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		platform: { env: { GH_MEDIA: { resumeMultipartUpload } } },
		url,
		request: new Request(url, {
			method: 'PUT',
			headers: {
				'Content-Type': 'application/octet-stream',
				'Content-Length': String(length)
			},
			body: new Uint8Array(length)
		})
	} as unknown as Parameters<typeof PUT>[0];
}

describe('PUT /api/recipe/[ID]/media/upload/part', () => {
	beforeEach(() => {
		uploadPart.mockReset().mockResolvedValue({ partNumber: 1, etag: 'e1' });
		resumeMultipartUpload.mockReset().mockReturnValue({ uploadPart });
		GET.mockReset().mockResolvedValue({
			response: { ok: true, status: 200 },
			data: { can_edit: true }
		});
	});

	it('stores the part', async () => {
		const response = await PUT(makeEvent());

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ partNumber: 1, etag: 'e1' });
		expect(resumeMultipartUpload).toHaveBeenCalledWith(KEY, 'upload-1');
	});

	it('answers 401 json without a session', async () => {
		expect((await PUT(makeEvent({ session: null }))).status).toBe(401);
		expect(uploadPart).not.toHaveBeenCalled();
	});

	it.each([
		'recipes/6/123e4567-e89b-12d3-a456-426614174000.png',
		'people/5/123e4567-e89b-12d3-a456-426614174000.png'
	])('rejects the key "%s" of another scope or recipe', async (key) => {
		expect((await PUT(makeEvent({ key }))).status).toBe(400);
		expect(uploadPart).not.toHaveBeenCalled();
	});

	it('rechecks that the user can edit the recipe', async () => {
		GET.mockResolvedValue({ response: { ok: true, status: 200 }, data: { can_edit: false } });
		expect((await PUT(makeEvent())).status).toBe(403);
		expect(uploadPart).not.toHaveBeenCalled();
	});

	it('enforces the 25 MB image limit on the declared size', async () => {
		expect((await PUT(makeEvent({ size: String(25 * 1024 * 1024 + 1) }))).status).toBe(400);
	});

	it('rejects a part length that does not match the declared size', async () => {
		expect((await PUT(makeEvent({ length: 99 }))).status).toBe(400);
		expect((await PUT(makeEvent({ partNumber: '2' }))).status).toBe(400);
		expect(uploadPart).not.toHaveBeenCalled();
	});
});
