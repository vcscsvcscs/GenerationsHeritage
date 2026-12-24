import { beforeEach, describe, expect, it, vi } from 'vitest';

const { DELETE: upstream } = vi.hoisted(() => ({ DELETE: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { DELETE: upstream } }));

import { DELETE } from './+server';

const list = vi.fn();
const del = vi.fn();

function makeEvent(
	opts: {
		id?: string;
		session?: { userId: number } | null;
		waitUntil?: unknown;
		bucket?: unknown;
	} = {}
) {
	return {
		params: { ID: opts.id ?? '12' },
		locals: { session: opts.session === undefined ? { userId: 4 } : opts.session },
		platform: {
			env: { GH_MEDIA: 'bucket' in opts ? opts.bucket : { list, delete: del } },
			ctx: opts.waitUntil ? { waitUntil: opts.waitUntil } : undefined
		}
	} as unknown as Parameters<typeof DELETE>[0];
}

const ok = (status = 204) => ({ response: new Response(null, { status }) });
const fail = (status: number) => ({
	error: { msg: 'no' },
	response: new Response(null, { status })
});

describe('DELETE /api/person/[ID]/hard-delete', () => {
	beforeEach(() => {
		upstream.mockReset();
		list.mockReset().mockResolvedValue({ objects: [{ key: 'people/12/a.png' }], truncated: false });
		del.mockReset().mockResolvedValue(undefined);
	});

	it('cleans up the media prefix after success and passes the user header', async () => {
		upstream.mockResolvedValue(ok());
		const res = await DELETE(makeEvent());
		expect(res.status).toBe(204);
		expect(upstream.mock.calls[0][1].params.header['X-User-ID']).toBe(4);
		expect(upstream.mock.calls[0][1].params.path.id).toBe(12);
		expect(list).toHaveBeenCalledWith({ prefix: 'people/12/', cursor: undefined });
		expect(del).toHaveBeenCalledWith(['people/12/a.png']);
	});

	it('cleans up the events and recipes that were deleted along with the person', async () => {
		upstream.mockResolvedValue({
			data: {
				deleted_life_events: ['0b5e3b0a-3c43-4a53-9b0e-111111111111'],
				deleted_recipes: [3]
			},
			...ok(200)
		});
		await DELETE(makeEvent());
		expect(list.mock.calls.map(([options]) => options.prefix)).toEqual([
			'people/12/',
			'events/0b5e3b0a-3c43-4a53-9b0e-111111111111/',
			'recipes/3/'
		]);
	});

	it.each([403, 404, 409, 500])('does not clean up on db status %i', async (status) => {
		upstream.mockResolvedValue(fail(status));
		const res = await DELETE(makeEvent());
		expect(res.status).toBe(status);
		expect(list).not.toHaveBeenCalled();
		expect(del).not.toHaveBeenCalled();
	});

	it('keeps the response when cleanup fails', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		upstream.mockResolvedValue(ok());
		list.mockRejectedValue(new Error('r2 down'));
		const res = await DELETE(makeEvent());
		expect(res.status).toBe(204);
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});

	it('uses waitUntil when present', async () => {
		upstream.mockResolvedValue(ok());
		const waitUntil = vi.fn();
		const res = await DELETE(makeEvent({ waitUntil }));
		expect(res.status).toBe(204);
		expect(waitUntil).toHaveBeenCalledOnce();
		await waitUntil.mock.calls[0][0];
		expect(del).toHaveBeenCalled();
	});

	it('still returns the db result when the bucket binding is missing', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		upstream.mockResolvedValue(ok());
		const res = await DELETE(makeEvent({ bucket: undefined }));
		expect(res.status).toBe(204);
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});

	it('answers 401 without a session', async () => {
		expect((await DELETE(makeEvent({ session: null }))).status).toBe(401);
	});

	it.each(['abc', '-1', '1.5'])('rejects invalid id %s', async (id) => {
		expect((await DELETE(makeEvent({ id }))).status).toBe(400);
		expect(upstream).not.toHaveBeenCalled();
	});
});
