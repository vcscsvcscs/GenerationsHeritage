import { afterEach, describe, expect, it, vi } from 'vitest';
import { savePatch } from './savePatch';

describe('savePatch', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('PATCHes the draft to the given url and returns null on success', async () => {
		const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
		vi.stubGlobal('fetch', fetchMock);

		await expect(savePatch('/api/recipe/4', { title: 'x' }, 'recipe')).resolves.toBeNull();

		expect(fetchMock).toHaveBeenCalledWith('/api/recipe/4', {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ title: 'x' })
		});
	});

	it('labels the failure with the entity name', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(Response.json({ msg: 'no' }, { status: 403 }))
		);

		await expect(savePatch('/api/recipe/4', {}, 'recipe')).resolves.toBe(
			'Error saving recipe data, status: 403 {"msg":"no"}'
		);
	});
});
