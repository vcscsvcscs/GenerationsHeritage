import { describe, expect, it, vi } from 'vitest';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

import {
	deleteMediaKey,
	mediaPrefix,
	parseAndValidateUpload,
	parseMediaKey,
	storeMedia
} from './media';
import { canViewRecipe, requireManageRecipe } from './recipeAccess';

const UUID = '123e4567-e89b-12d3-a456-426614174000';

function upload(file: File | null) {
	const body = new FormData();
	if (file) body.append('file', file);
	return new Request('http://localhost/x', { method: 'POST', body });
}

describe('parseMediaKey', () => {
	it('parses people and recipes keys', () => {
		expect(parseMediaKey(`people/12/${UUID}.png`)).toEqual({ scope: 'people', id: 12 });
		expect(parseMediaKey(`recipes/5/${UUID}.mp4`)).toEqual({ scope: 'recipes', id: 5 });
	});

	it.each([
		`other/1/${UUID}.png`,
		`recipes/1/../2/${UUID}.png`,
		`recipes/x/${UUID}.png`,
		'recipes/1/x.png',
		''
	])('rejects %s', (key) => {
		expect(parseMediaKey(key)).toBeNull();
	});
});

describe('parseAndValidateUpload', () => {
	it('returns the file', async () => {
		const file = new File(['d'], 'a.png', { type: 'image/png' });
		const result = await parseAndValidateUpload(upload(file));
		expect('file' in result && result.file.name).toBe('a.png');
	});

	it.each([
		[null, 400],
		[new File(['d'], 'a.svg', { type: 'image/svg+xml' }), 415],
		[new File(['d'], 'a.pdf', { type: 'application/pdf' }), 415]
	])('rejects invalid uploads with %#', async (file, status) => {
		const result = await parseAndValidateUpload(upload(file));
		expect('error' in result && result.error.status).toBe(status);
	});

	it('rejects non-images when imageOnly', async () => {
		const result = await parseAndValidateUpload(
			upload(new File(['d'], 'a.mp4', { type: 'video/mp4' })),
			{
				imageOnly: true
			}
		);
		expect('error' in result && result.error.status).toBe(415);
	});

	it('rejects oversized files', async () => {
		const big = new File([new Uint8Array(25 * 1024 * 1024 + 1)], 'b.mp4', { type: 'video/mp4' });
		const result = await parseAndValidateUpload(upload(big));
		expect('error' in result && result.error.status).toBe(413);
	});
});

describe('storeMedia / deleteMediaKey', () => {
	it('stores under the prefix, including a recipes prefix', async () => {
		const put = vi.fn().mockResolvedValue({});
		const file = new File(['d'], 'Pic.PNG', { type: 'image/png' });

		const response = await storeMedia(
			{ put } as unknown as R2Bucket,
			mediaPrefix('recipes', 4),
			file
		);

		expect(response.status).toBe(201);
		const { key, url } = (await response.json()) as { key: string; url: string };
		expect(key).toMatch(/^recipes\/4\/[0-9a-f-]{36}\.png$/);
		expect(url).toBe(`/api/media/${key}`);
	});

	it('maps storage and delete failures to 500', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const bucket = {
			put: vi.fn().mockRejectedValue(new Error('x')),
			delete: vi.fn().mockRejectedValue(new Error('x'))
		} as unknown as R2Bucket;

		expect(
			(await storeMedia(bucket, 'people/1', new File(['d'], 'a.png', { type: 'image/png' }))).status
		).toBe(500);
		expect((await deleteMediaKey(bucket, 'people/1/k')).status).toBe(500);
	});

	it('deletes with 204', async () => {
		const remove = vi.fn().mockResolvedValue(undefined);
		const response = await deleteMediaKey({ delete: remove } as unknown as R2Bucket, 'k');
		expect(response.status).toBe(204);
		expect(remove).toHaveBeenCalledWith('k');
	});
});

describe('recipeAccess', () => {
	it('canViewRecipe asks the db-adapter and fails closed', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		GET.mockResolvedValue({ response: { ok: true } });
		expect(await canViewRecipe(1, 2)).toBe(true);
		expect(GET).toHaveBeenCalledWith('/recipe/{id}', {
			params: { path: { id: 1 }, header: { 'X-User-ID': 2 } }
		});

		GET.mockResolvedValue({ response: { ok: false } });
		expect(await canViewRecipe(1, 2)).toBe(false);
		GET.mockRejectedValue(new Error('down'));
		expect(await canViewRecipe(1, 2)).toBe(false);
	});

	it('requireManageRecipe denies until implemented', async () => {
		expect((await requireManageRecipe(1, 2))?.status).toBe(403);
	});
});
