import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './+server';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

const complete = vi.fn();
const head = vi.fn();
const remove = vi.fn();
const resumeMultipartUpload = vi.fn();
const KEY = 'recipes/5/123e4567-e89b-12d3-a456-426614174000.png';

function makeEvent(
	opts: {
		id?: string;
		key?: string;
		session?: { userId: number } | null;
		size?: string;
		kind?: string;
	} = {}
) {
	const url = new URL('http://localhost/api/recipe/5/media/upload/complete');
	url.searchParams.set('key', opts.key ?? KEY);
	url.searchParams.set('uploadId', 'upload-1');
	url.searchParams.set('size', opts.size ?? '100');
	if (opts.kind) url.searchParams.set('kind', opts.kind);
	return {
		params: { ID: opts.id ?? '5' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		platform: { env: { GH_MEDIA: { resumeMultipartUpload, head, delete: remove } } },
		url,
		request: new Request(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ parts: [{ partNumber: 1, etag: 'e1' }] })
		})
	} as unknown as Parameters<typeof POST>[0];
}

const object = (over: Record<string, unknown> = {}) => ({
	size: 100,
	httpMetadata: { contentType: 'image/png' },
	customMetadata: { size: '100', uploader: '1', kind: 'image' },
	...over
});

describe('POST /api/recipe/[ID]/media/upload/complete', () => {
	beforeEach(() => {
		complete.mockReset().mockResolvedValue({});
		head.mockReset().mockResolvedValue(object());
		remove.mockReset().mockResolvedValue(undefined);
		resumeMultipartUpload.mockReset().mockReturnValue({ complete });
		GET.mockReset().mockResolvedValue({
			response: { ok: true, status: 200 },
			data: { can_edit: true }
		});
	});

	it('assembles and verifies the object', async () => {
		const response = await POST(makeEvent());

		expect(response.status).toBe(201);
		expect(await response.json()).toEqual({ url: `/api/media/${KEY}`, key: KEY });
		expect(complete).toHaveBeenCalledWith([{ partNumber: 1, etag: 'e1' }]);
		expect(remove).not.toHaveBeenCalled();
	});

	it('answers 401 json without a session', async () => {
		expect((await POST(makeEvent({ session: null }))).status).toBe(401);
		expect(complete).not.toHaveBeenCalled();
	});

	it.each([
		'recipes/6/123e4567-e89b-12d3-a456-426614174000.png',
		'people/5/123e4567-e89b-12d3-a456-426614174000.png'
	])('rejects the key "%s" of another scope or recipe', async (key) => {
		expect((await POST(makeEvent({ key }))).status).toBe(400);
		expect(complete).not.toHaveBeenCalled();
	});

	it('rechecks that the user can edit the recipe', async () => {
		GET.mockResolvedValue({ response: { ok: true, status: 200 }, data: { can_edit: false } });
		expect((await POST(makeEvent())).status).toBe(403);
		expect(complete).not.toHaveBeenCalled();
	});

	it('deletes the object when its size differs from the declared one', async () => {
		head.mockResolvedValue(object({ size: 101 }));
		expect((await POST(makeEvent())).status).toBe(400);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('deletes the object when it was started by someone else', async () => {
		head.mockResolvedValue(
			object({ customMetadata: { size: '100', uploader: '2', kind: 'image' } })
		);
		expect((await POST(makeEvent())).status).toBe(400);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('deletes a non-image object', async () => {
		head.mockResolvedValue(object({ httpMetadata: { contentType: 'video/mp4' } }));
		expect((await POST(makeEvent())).status).toBe(415);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('is idempotent when complete fails but the object was already assembled by this user', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		complete.mockRejectedValue(new Error('already completed'));
		expect((await POST(makeEvent())).status).toBe(201);
		expect(remove).not.toHaveBeenCalled();
	});

	it('returns a non-retryable 409 when R2 rejects the parts', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		head.mockResolvedValue(null);
		complete.mockRejectedValue(new Error('complete: One or more parts are invalid. (10025)'));
		expect((await POST(makeEvent())).status).toBe(409);
	});

	it('keeps 500 for transient complete errors', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		head.mockResolvedValue(null);
		complete.mockRejectedValue(new Error('internal error (10001)'));
		expect((await POST(makeEvent())).status).toBe(500);
	});
});
