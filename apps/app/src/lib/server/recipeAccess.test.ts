import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canViewRecipe, requireManageRecipe } from './recipeAccess';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

const reply = (status: number, data?: unknown) => ({
	data,
	response: { status, ok: status >= 200 && status < 300 }
});

describe('canViewRecipe', () => {
	beforeEach(() => {
		GET.mockReset();
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});

	it('allows when the recipe detail is readable', async () => {
		GET.mockResolvedValue(reply(200, { can_edit: false }));
		expect(await canViewRecipe(5, 1)).toBe(true);
		expect(GET).toHaveBeenCalledWith('/recipe/{id}', {
			params: { path: { id: 5 }, header: { 'X-User-ID': 1 } }
		});
	});

	it('denies on non-2xx and on errors', async () => {
		GET.mockResolvedValue(reply(404));
		expect(await canViewRecipe(5, 1)).toBe(false);
		GET.mockRejectedValue(new Error('down'));
		expect(await canViewRecipe(5, 1)).toBe(false);
	});
});

describe('requireManageRecipe', () => {
	beforeEach(() => {
		GET.mockReset();
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});

	it('allows when can_edit is true', async () => {
		GET.mockResolvedValue(reply(200, { can_edit: true }));
		expect(await requireManageRecipe(5, 1)).toBeNull();
		expect(GET).toHaveBeenCalledWith('/recipe/{id}', {
			params: { path: { id: 5 }, header: { 'X-User-ID': 1 } }
		});
	});

	it.each([
		[200, { can_edit: false }, 403],
		[200, {}, 403],
		[401, undefined, 403],
		[403, undefined, 403],
		[404, undefined, 404],
		[500, undefined, 502]
	])('maps status %i %j to %i', async (status, data, expected) => {
		GET.mockResolvedValue(reply(status, data));
		expect((await requireManageRecipe(5, 1))?.status).toBe(expected);
	});

	it('returns 502 when the db-adapter is unreachable', async () => {
		GET.mockRejectedValue(new Error('down'));
		expect((await requireManageRecipe(5, 1))?.status).toBe(502);
	});
});
