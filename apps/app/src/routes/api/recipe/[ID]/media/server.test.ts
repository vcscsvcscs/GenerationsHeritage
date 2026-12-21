import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, POST } from './+server';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

const put = vi.fn();
const remove = vi.fn();
const KEY = 'recipes/3/123e4567-e89b-12d3-a456-426614174000.png';

function makeEvent(
	opts: {
		id?: string;
		session?: { userId: number } | null;
		bucket?: unknown;
		file?: File | null;
	} = {}
) {
	const body = new FormData();
	if (opts.file !== null) {
		body.append('file', opts.file ?? new File(['data'], 'dish.JPG', { type: 'image/jpeg' }));
	}
	return {
		params: { ID: opts.id ?? '3' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		platform: { env: { GH_MEDIA: 'bucket' in opts ? opts.bucket : { put, delete: remove } } },
		url: new URL('http://localhost/api/recipe/3/media'),
		request: new Request('http://localhost/api/recipe/3/media', { method: 'POST', body })
	} as unknown as Parameters<typeof POST>[0];
}

function makeDeleteEvent(
	opts: { id?: string; key?: string; session?: { userId: number } | null; bucket?: unknown } = {}
) {
	return {
		params: { ID: opts.id ?? '3' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		platform: { env: { GH_MEDIA: 'bucket' in opts ? opts.bucket : { put, delete: remove } } },
		url: new URL(`http://localhost/api/recipe/3/media?key=${opts.key ?? KEY}`)
	} as unknown as Parameters<typeof DELETE>[0];
}

describe('POST /api/recipe/[ID]/media', () => {
	beforeEach(() => {
		put.mockReset().mockResolvedValue({});
		remove.mockReset().mockResolvedValue(undefined);
		GET.mockReset().mockResolvedValue({ response: { ok: true, status: 200 } });
	});

	it('redirects to login without a session', async () => {
		await expect(POST(makeEvent({ session: null }))).rejects.toMatchObject({ status: 302 });
	});

	it('fails when the R2 binding is missing', async () => {
		expect((await POST(makeEvent({ bucket: undefined }))).status).toBe(500);
	});

	it('stores the image under recipes/{id}/{uuid}.{ext} after the manage check', async () => {
		const response = await POST(makeEvent());

		expect(response.status).toBe(201);
		const { url, key } = (await response.json()) as { url: string; key: string };
		expect(key).toMatch(/^recipes\/3\/[0-9a-f-]{36}\.jpg$/);
		expect(url).toBe(`/api/media/${key}`);
		expect(GET).toHaveBeenCalledWith('/recipe/{id}/manage', {
			params: { path: { id: 3 }, header: { 'X-User-ID': 1 } }
		});
	});

	it.each([
		[403, 403],
		[404, 404],
		[500, 502]
	])('maps a manage %i response to %i', async (status, expected) => {
		GET.mockResolvedValue({ response: { ok: false, status } });

		expect((await POST(makeEvent())).status).toBe(expected);
		expect(put).not.toHaveBeenCalled();
	});

	it.each(['video/mp4', 'audio/mpeg', 'image/svg+xml', 'application/pdf'])(
		'rejects %s',
		async (type) => {
			const response = await POST(makeEvent({ file: new File(['d'], 'f.bin', { type }) }));
			expect(response.status).toBe(415);
			expect(put).not.toHaveBeenCalled();
		}
	);

	it('rejects an invalid id and a missing file', async () => {
		expect((await POST(makeEvent({ id: 'abc' }))).status).toBe(400);
		expect((await POST(makeEvent({ file: null }))).status).toBe(400);
	});

	it('returns 500 when R2 fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		put.mockRejectedValue(new Error('boom'));
		expect((await POST(makeEvent())).status).toBe(500);
	});
});

describe('DELETE /api/recipe/[ID]/media', () => {
	beforeEach(() => {
		remove.mockReset().mockResolvedValue(undefined);
		GET.mockReset().mockResolvedValue({ response: { ok: true, status: 200 } });
	});

	it('redirects to login without a session', async () => {
		await expect(DELETE(makeDeleteEvent({ session: null }))).rejects.toMatchObject({
			status: 302
		});
	});

	it('fails when the R2 binding is missing', async () => {
		expect((await DELETE(makeDeleteEvent({ bucket: undefined }))).status).toBe(500);
	});

	it('deletes an object under the recipe prefix', async () => {
		const response = await DELETE(makeDeleteEvent());
		expect(response.status).toBe(204);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('denies when the user cannot manage the recipe', async () => {
		GET.mockResolvedValue({ response: { ok: false, status: 403 } });
		expect((await DELETE(makeDeleteEvent())).status).toBe(403);
		expect(remove).not.toHaveBeenCalled();
	});

	it.each([
		'recipes/4/123e4567-e89b-12d3-a456-426614174000.png',
		'people/3/123e4567-e89b-12d3-a456-426614174000.png',
		'recipes/3/../4/123e4567-e89b-12d3-a456-426614174000.png',
		''
	])('rejects the key "%s" outside recipes/{ID}/', async (key) => {
		expect((await DELETE(makeDeleteEvent({ key }))).status).toBe(400);
		expect(remove).not.toHaveBeenCalled();
	});

	it('returns 500 when R2 fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		remove.mockRejectedValue(new Error('boom'));
		expect((await DELETE(makeDeleteEvent())).status).toBe(500);
	});
});
