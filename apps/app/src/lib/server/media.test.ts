import { describe, expect, it, vi } from 'vitest';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

import {
	cleanupMediaAfterHardDelete,
	deleteMediaKey,
	deleteMediaPrefix,
	mediaPrefix,
	parseMediaKey
} from './media';

const UUID = '123e4567-e89b-12d3-a456-426614174000';

describe('parseMediaKey', () => {
	it('parses people and recipes keys', () => {
		expect(parseMediaKey(`people/12/${UUID}.png`)).toEqual({ scope: 'people', id: 12 });
		expect(parseMediaKey(`recipes/5/${UUID}.mp4`)).toEqual({ scope: 'recipes', id: 5 });
	});

	it('parses life event keys, whose ids are uuids', () => {
		expect(parseMediaKey(`events/${UUID}/${UUID}.mp4`)).toEqual({ scope: 'events', id: UUID });
		expect(parseMediaKey(`events/5/${UUID}.mp4`)).toBeNull();
		expect(parseMediaKey(`people/${UUID}/${UUID}.png`)).toBeNull();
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

describe('deleteMediaPrefix', () => {
	function fakeBucket(keys: string[], pageSize = 1000) {
		const store = new Set(keys);
		const deleteCalls: string[][] = [];
		const list = vi.fn(async ({ prefix, cursor }: { prefix: string; cursor?: string }) => {
			const matching = keys.filter((k) => k.startsWith(prefix));
			const start = cursor ? Number(cursor) : 0;
			const page = matching.slice(start, start + pageSize);
			const truncated = start + pageSize < matching.length;
			return {
				objects: page.map((key) => ({ key })),
				truncated,
				cursor: truncated ? String(start + pageSize) : undefined
			};
		});
		const del = vi.fn(async (batch: string[]) => {
			deleteCalls.push(batch);
			batch.forEach((k) => store.delete(k));
		});
		return { bucket: { list, delete: del } as unknown as R2Bucket, store, list, del, deleteCalls };
	}

	it('returns 0 and deletes nothing for an empty prefix', async () => {
		const { bucket, del } = fakeBucket(['people/1/a.png']);
		expect(await deleteMediaPrefix(bucket, 'recipes', 5)).toEqual({ deleted: 0 });
		expect(del).not.toHaveBeenCalled();
	});

	it('follows the cursor across pages', async () => {
		const keys = Array.from({ length: 5 }, (_, i) => `recipes/2/${i}.png`);
		const { bucket, list, store } = fakeBucket(keys, 2);
		expect(await deleteMediaPrefix(bucket, 'recipes', 2)).toEqual({ deleted: 5 });
		expect(list).toHaveBeenCalledTimes(3);
		expect(list).toHaveBeenCalledWith({ prefix: 'recipes/2/', cursor: undefined });
		expect(store.size).toBe(0);
	});

	it('deletes in batches of at most 1000 keys', async () => {
		const keys = Array.from({ length: 2500 }, (_, i) => `people/9/${i}.png`);
		const { bucket, deleteCalls } = fakeBucket(keys, 2500);
		expect(await deleteMediaPrefix(bucket, 'people', 9)).toEqual({ deleted: 2500 });
		expect(deleteCalls.map((c) => c.length)).toEqual([1000, 1000, 500]);
	});

	it('only touches the exact prefix', async () => {
		const { bucket, store, list } = fakeBucket([
			'recipes/12/a.png',
			'recipes/123/b.png',
			'recipes/1/c.png',
			'people/12/d.png'
		]);
		expect(await deleteMediaPrefix(bucket, 'recipes', 12)).toEqual({ deleted: 1 });
		expect(list.mock.calls[0][0].prefix).toBe('recipes/12/');
		expect([...store].sort()).toEqual(['people/12/d.png', 'recipes/1/c.png', 'recipes/123/b.png']);
	});

	it('ignores listed keys outside the prefix and rejects invalid ids', async () => {
		const del = vi.fn();
		const bucket = {
			list: vi.fn(async () => ({ objects: [{ key: 'recipes/123/x.png' }], truncated: false })),
			delete: del
		} as unknown as R2Bucket;
		expect(await deleteMediaPrefix(bucket, 'recipes', 12)).toEqual({ deleted: 0 });
		expect(del).not.toHaveBeenCalled();
		await expect(deleteMediaPrefix(bucket, 'recipes', -1)).rejects.toThrow();
	});
});

describe('cleanupMediaAfterHardDelete', () => {
	const bucketOf = (list: unknown) => ({ list, delete: vi.fn() }) as unknown as R2Bucket;

	it('uses waitUntil when available', async () => {
		const waitUntil = vi.fn();
		const list = vi.fn(async () => ({ objects: [], truncated: false }));
		await cleanupMediaAfterHardDelete(
			{ env: { GH_MEDIA: bucketOf(list) }, ctx: { waitUntil } } as unknown as App.Platform,
			'recipes',
			3
		);
		expect(waitUntil).toHaveBeenCalledOnce();
		await waitUntil.mock.calls[0][0];
		expect(list).toHaveBeenCalledWith({ prefix: 'recipes/3/', cursor: undefined });
	});

	it('awaits cleanup without waitUntil and swallows errors', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const list = vi.fn().mockRejectedValue(new Error('r2 down'));
		await expect(
			cleanupMediaAfterHardDelete(
				{ env: { GH_MEDIA: bucketOf(list) } } as unknown as App.Platform,
				'people',
				3
			)
		).resolves.toBeUndefined();
		expect(list).toHaveBeenCalled();
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});

	it('logs when the binding is missing', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		await cleanupMediaAfterHardDelete(undefined, 'people', 3);
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});
});
