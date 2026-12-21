import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, POST } from './+server';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

const createMultipartUpload = vi.fn();
const abort = vi.fn();
const resumeMultipartUpload = vi.fn();
const KEY = 'recipes/5/123e4567-e89b-12d3-a456-426614174000.png';
const MB = 1024 * 1024;

function makeEvent(
	opts: {
		id?: string;
		session?: { userId: number } | null;
		bucket?: unknown;
		body?: Record<string, unknown>;
	} = {}
) {
	return {
		params: { ID: opts.id ?? '5' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		platform: {
			env: {
				GH_MEDIA: 'bucket' in opts ? opts.bucket : { createMultipartUpload, resumeMultipartUpload }
			}
		},
		request: new Request('http://localhost/api/recipe/5/media/upload', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(opts.body ?? { contentType: 'image/jpeg', size: 1000 })
		})
	} as unknown as Parameters<typeof POST>[0];
}

function makeAbortEvent(
	opts: { id?: string; key?: string; session?: { userId: number } | null; kind?: string } = {}
) {
	const url = new URL('http://localhost/api/recipe/5/media/upload');
	url.searchParams.set('key', opts.key ?? KEY);
	url.searchParams.set('uploadId', 'upload-1');
	if (opts.kind) url.searchParams.set('kind', opts.kind);
	return {
		params: { ID: opts.id ?? '5' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		platform: { env: { GH_MEDIA: { resumeMultipartUpload } } },
		url
	} as unknown as Parameters<typeof DELETE>[0];
}

const allowed = () =>
	GET.mockResolvedValue({ response: { ok: true, status: 200 }, data: { can_edit: true } });

describe('POST /api/recipe/[ID]/media/upload', () => {
	beforeEach(() => {
		createMultipartUpload.mockReset().mockResolvedValue({ uploadId: 'upload-1' });
		abort.mockReset().mockResolvedValue(undefined);
		resumeMultipartUpload.mockReset().mockReturnValue({ abort });
		GET.mockReset();
		allowed();
	});

	it('starts an upload under the recipe prefix with the image kind', async () => {
		const response = await POST(makeEvent());

		expect(response.status).toBe(201);
		const body = (await response.json()) as { key: string; uploadId: string; partCount: number };
		expect(body.key).toMatch(/^recipes\/5\/[0-9a-f-]{36}\.jpg$/);
		expect(body.partCount).toBe(1);
		expect(createMultipartUpload).toHaveBeenCalledWith(body.key, {
			httpMetadata: { contentType: 'image/jpeg' },
			customMetadata: { size: '1000', uploader: '1', kind: 'image' }
		});
	});

	it('answers 401 json without a session and never touches R2', async () => {
		const response = await POST(makeEvent({ session: null }));
		expect(response.status).toBe(401);
		expect(createMultipartUpload).not.toHaveBeenCalled();
	});

	it('fails when the R2 binding is missing', async () => {
		expect((await POST(makeEvent({ bucket: undefined }))).status).toBe(500);
	});

	it.each(['0', '-1', 'abc', '1.5'])('rejects the recipe id %s', async (id) => {
		expect((await POST(makeEvent({ id }))).status).toBe(400);
	});

	it('denies users who cannot edit the recipe', async () => {
		GET.mockResolvedValue({ response: { ok: true, status: 200 }, data: { can_edit: false } });
		expect((await POST(makeEvent())).status).toBe(403);
		GET.mockResolvedValue({ response: { ok: false, status: 404 } });
		expect((await POST(makeEvent())).status).toBe(404);
		expect(createMultipartUpload).not.toHaveBeenCalled();
	});

	it.each(['video/mp4', 'audio/mpeg', 'image/svg+xml', 'text/html'])(
		'accepts images only, not %s',
		async (contentType) => {
			expect((await POST(makeEvent({ body: { contentType, size: 10 } }))).status).toBe(415);
		}
	);

	it('limits recipe photos to 25 MB', async () => {
		expect(
			(await POST(makeEvent({ body: { contentType: 'image/png', size: 25 * MB } }))).status
		).toBe(201);
		expect(
			(await POST(makeEvent({ body: { contentType: 'image/png', size: 25 * MB + 1 } }))).status
		).toBe(413);
	});

	it('does not let the client choose a kind', async () => {
		const body = { contentType: 'image/png', size: 10, kind: 'profile_picture' };
		expect((await POST(makeEvent({ body }))).status).toBe(400);
	});
});

describe('DELETE /api/recipe/[ID]/media/upload (abort)', () => {
	beforeEach(() => {
		abort.mockReset().mockResolvedValue(undefined);
		resumeMultipartUpload.mockReset().mockReturnValue({ abort });
		GET.mockReset();
		allowed();
	});

	it('aborts the upload', async () => {
		expect((await DELETE(makeAbortEvent())).status).toBe(204);
		expect(resumeMultipartUpload).toHaveBeenCalledWith(KEY, 'upload-1');
		expect(abort).toHaveBeenCalled();
	});

	it('answers 401 json without a session', async () => {
		expect((await DELETE(makeAbortEvent({ session: null }))).status).toBe(401);
	});

	it.each([
		'recipes/6/123e4567-e89b-12d3-a456-426614174000.png',
		'people/5/123e4567-e89b-12d3-a456-426614174000.png',
		'recipes/05/123e4567-e89b-12d3-a456-426614174000.png',
		'recipes/5/x.png',
		''
	])('rejects the key "%s"', async (key) => {
		expect((await DELETE(makeAbortEvent({ key }))).status).toBe(400);
		expect(abort).not.toHaveBeenCalled();
	});

	it('rechecks the permission', async () => {
		GET.mockResolvedValue({ response: { ok: true, status: 200 }, data: { can_edit: false } });
		expect((await DELETE(makeAbortEvent())).status).toBe(403);
		expect(abort).not.toHaveBeenCalled();
	});

	it('rejects a client supplied kind', async () => {
		expect((await DELETE(makeAbortEvent({ kind: 'profile_picture' }))).status).toBe(400);
	});
});
