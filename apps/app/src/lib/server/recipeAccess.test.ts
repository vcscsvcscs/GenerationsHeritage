import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canViewRecipe, requireManageRecipe } from './recipeAccess';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

describe('requireManageRecipe', () => {
	beforeEach(() => {
		GET.mockReset().mockResolvedValue({ response: { ok: true, status: 200 } });
	});

	it('allows on 2xx and sends the user header', async () => {
		await expect(requireManageRecipe(5, 1)).resolves.toBeNull();
		expect(GET).toHaveBeenCalledWith('/recipe/{id}/manage', {
			params: { path: { id: 5 }, header: { 'X-User-ID': 1 } }
		});
	});

	it.each([
		[401, 403],
		[403, 403],
		[404, 404],
		[500, 502],
		[503, 502]
	])('maps %i to %i', async (status, expected) => {
		GET.mockResolvedValue({ response: { ok: false, status } });
		const denied = await requireManageRecipe(5, 1);
		expect(denied?.status).toBe(expected);
	});

	it('maps a network error to 502', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		GET.mockRejectedValue(new Error('down'));
		expect((await requireManageRecipe(5, 1))?.status).toBe(502);
	});
});

describe('canViewRecipe', () => {
	beforeEach(() => GET.mockReset());

	it('reflects the response and fails closed on errors', async () => {
		GET.mockResolvedValueOnce({ response: { ok: true } });
		expect(await canViewRecipe(5, 1)).toBe(true);
		GET.mockResolvedValueOnce({ response: { ok: false } });
		expect(await canViewRecipe(5, 1)).toBe(false);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		GET.mockRejectedValueOnce(new Error('x'));
		expect(await canViewRecipe(5, 1)).toBe(false);
	});
});
