import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE } from './+server';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

const put = vi.fn();
const remove = vi.fn();
const KEY = 'recipes/3/123e4567-e89b-12d3-a456-426614174000.png';

const editable = () =>
	GET.mockResolvedValue({ data: { can_edit: true }, response: { status: 200 } });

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

describe('DELETE /api/recipe/[ID]/media', () => {
	beforeEach(() => {
		remove.mockReset().mockResolvedValue(undefined);
		editable();
	});

	it('answers 401 json without a session', async () => {
		expect((await DELETE(makeDeleteEvent({ session: null }))).status).toBe(401);
		expect(remove).not.toHaveBeenCalled();
	});

	it('fails when the R2 binding is missing', async () => {
		expect((await DELETE(makeDeleteEvent({ bucket: undefined }))).status).toBe(500);
	});

	it('deletes an object under the recipe prefix', async () => {
		const response = await DELETE(makeDeleteEvent());

		expect(response.status).toBe(204);
		expect(remove).toHaveBeenCalledWith(KEY);
	});

	it('refuses when the user cannot edit the recipe', async () => {
		GET.mockResolvedValue({ data: { can_edit: false }, response: { status: 200 } });

		expect((await DELETE(makeDeleteEvent())).status).toBe(403);
		expect(remove).not.toHaveBeenCalled();
	});

	it('returns 404 when the recipe is gone', async () => {
		GET.mockResolvedValue({ response: { status: 404 } });

		expect((await DELETE(makeDeleteEvent())).status).toBe(404);
		expect(remove).not.toHaveBeenCalled();
	});

	it.each([
		'recipes/4/123e4567-e89b-12d3-a456-426614174000.png',
		'people/3/123e4567-e89b-12d3-a456-426614174000.png',
		'recipes/3/../4/123e4567-e89b-12d3-a456-426614174000.png',
		'recipes/3/x.png',
		''
	])('rejects the key "%s" outside recipes/{ID}/', async (key) => {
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
