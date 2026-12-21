import { describe, expect, it, vi } from 'vitest';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

import { deleteMediaKey, mediaPrefix, parseMediaKey } from './media';

const UUID = '123e4567-e89b-12d3-a456-426614174000';

describe('parseMediaKey', () => {
	it('parses people and recipes keys', () => {
		expect(parseMediaKey(`people/12/${UUID}.png`)).toEqual({ scope: 'people', id: 12 });
		expect(parseMediaKey(`recipes/5/${UUID}.mp4`)).toEqual({ scope: 'recipes', id: 5 });
	});

	it('accepts id 0 and 16 digit ids that are safe integers', () => {
		expect(parseMediaKey(`people/0/${UUID}.png`)).toEqual({ scope: 'people', id: 0 });
		expect(parseMediaKey(`people/9007199254740991/${UUID}.png`)?.id).toBe(9007199254740991);
	});

	it.each([
		`other/1/${UUID}.png`,
		`recipes/1/../2/${UUID}.png`,
		`recipes/x/${UUID}.png`,
		`recipes/01/${UUID}.png`,
		`people/-1/${UUID}.png`,
		`people/12345678901234567/${UUID}.png`,
		`people/9999999999999999/${UUID}.png`,
		'recipes/1/x.png',
		''
	])('rejects %s', (key) => {
		expect(parseMediaKey(key)).toBeNull();
	});
});

describe('mediaPrefix', () => {
	it('builds scoped prefixes', () => {
		expect(mediaPrefix('recipes', 4)).toBe('recipes/4');
		expect(mediaPrefix('people', 0)).toBe('people/0');
	});
});

describe('deleteMediaKey', () => {
	it('maps delete failures to 500', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const bucket = { delete: vi.fn().mockRejectedValue(new Error('x')) } as unknown as R2Bucket;
		expect((await deleteMediaKey(bucket, 'people/1/k')).status).toBe(500);
	});

	it('deletes with 204', async () => {
		const remove = vi.fn().mockResolvedValue(undefined);
		const response = await deleteMediaKey({ delete: remove } as unknown as R2Bucket, 'k');
		expect(response.status).toBe(204);
		expect(remove).toHaveBeenCalledWith('k');
	});
});
