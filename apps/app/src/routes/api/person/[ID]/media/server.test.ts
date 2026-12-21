import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE } from './+server';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

const put = vi.fn();
const remove = vi.fn();
const KEY = 'people/1/123e4567-e89b-12d3-a456-426614174000.png';

function makeDeleteEvent(
	opts: { id?: string; key?: string; session?: { userId: number } | null; bucket?: unknown } = {}
) {
	return {
		params: { ID: opts.id ?? '1' },
		locals: { session: opts.session === undefined ? { userId: 1 } : opts.session },
		platform: { env: { GH_MEDIA: 'bucket' in opts ? opts.bucket : { put, delete: remove } } },
		url: new URL(`http://localhost/api/person/1/media?key=${opts.key ?? KEY}`)
	} as unknown as Parameters<typeof DELETE>[0];
}

describe('DELETE /api/person/[ID]/media', () => {
	beforeEach(() => {
		remove.mockReset().mockResolvedValue(undefined);
		GET.mockReset().mockResolvedValue({ response: { ok: true, status: 200 } });
	});

	it('answers 401 json without a session', async () => {
		expect((await DELETE(makeDeleteEvent({ session: null }))).status).toBe(401);
		expect(remove).not.toHaveBeenCalled();
	});

	it('fails when the R2 binding is missing', async () => {
		expect((await DELETE(makeDeleteEvent({ bucket: undefined }))).status).toBe(500);
	});

	it('deletes an object under the person prefix', async () => {
		const response = await DELETE(makeDeleteEvent());

		expect(response.status).toBe(204);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('checks admin rights for another person and maps failures', async () => {
		const key = KEY.replace('people/1/', 'people/7/');
		GET.mockResolvedValue({ response: { ok: false, status: 401 } });

		const response = await DELETE(makeDeleteEvent({ id: '7', key }));

		expect(response.status).toBe(403);
		expect(remove).not.toHaveBeenCalled();
	});

	it.each([
		'people/2/123e4567-e89b-12d3-a456-426614174000.png',
		'people/1/../2/123e4567-e89b-12d3-a456-426614174000.png',
		'other/1/123e4567-e89b-12d3-a456-426614174000.png',
		'people/1/x.png',
		''
	])('rejects the key "%s" outside people/{ID}/', async (key) => {
		const response = await DELETE(makeDeleteEvent({ key }));

		expect(response.status).toBe(400);
		expect(remove).not.toHaveBeenCalled();
	});

	it('returns 500 when R2 fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		remove.mockRejectedValue(new Error('boom'));

		expect((await DELETE(makeDeleteEvent())).status).toBe(500);
	});
});
