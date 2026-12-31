import { beforeEach, describe, expect, it, vi } from 'vitest';

const { upstream, sessions, endAllConnections } = vi.hoisted(() => ({
	upstream: vi.fn(),
	endAllConnections: vi.fn(),
	sessions: {
		invalidateSession: vi.fn(),
		invalidateUserSessions: vi.fn(),
		deleteSessionTokenCookie: vi.fn()
	}
}));
vi.mock('$lib/api/client', () => ({ client: { DELETE: upstream } }));
vi.mock('$lib/server/session', () => sessions);
vi.mock('$lib/server/mcp/connections', () => ({ endAllConnections }));

import { DELETE } from './+server';

const list = vi.fn();
const del = vi.fn();

const run = (session: object | null = { id: '7:a', userId: 7 }, kv: unknown = 'kv') =>
	DELETE({
		locals: { session },
		platform: { env: { GH_MEDIA: { list, delete: del }, GH_SESSIONS: kv } }
	} as never);

const deleted = () =>
	upstream.mockResolvedValue({
		data: { deleted_life_events: ['0b5e3b0a-3c43-4a53-9b0e-111111111111'], deleted_recipes: [12] },
		response: new Response(null, { status: 200 })
	});

beforeEach(() => {
	vi.clearAllMocks();
	list.mockImplementation(async ({ prefix }) => ({
		objects: [{ key: `${prefix}x.png` }],
		truncated: false
	}));
});

describe('DELETE /api/account', () => {
	it('deletes in the database, then logs out everywhere, then deletes the media', async () => {
		deleted();
		const response = await run();

		expect(response.status).toBe(204);
		expect(upstream).toHaveBeenCalledWith('/account', {
			params: { header: { 'X-User-ID': 7 } }
		});
		expect(list.mock.calls.map(([options]) => options.prefix)).toEqual([
			'people/7/',
			'events/0b5e3b0a-3c43-4a53-9b0e-111111111111/',
			'recipes/12/'
		]);
		expect(del).toHaveBeenCalledTimes(3);
		expect(sessions.invalidateSession).toHaveBeenCalledWith('7:a', 'kv');
		expect(sessions.invalidateUserSessions).toHaveBeenCalledWith(7, 'kv');
		expect(endAllConnections).toHaveBeenCalledWith(expect.anything(), 7);
		expect(sessions.deleteSessionTokenCookie).toHaveBeenCalled();
		const order = [upstream, sessions.invalidateUserSessions, list].map(
			(mock) => mock.mock.invocationCallOrder[0]
		);
		expect(order).toEqual([...order].sort((a, b) => a - b));
	});

	it('disconnects the apps even when the sessions cannot be ended, and the other way round', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		deleted();
		sessions.invalidateUserSessions.mockRejectedValueOnce(new Error('kv down'));
		expect((await run()).status).toBe(204);
		expect(endAllConnections).toHaveBeenCalledTimes(1);

		endAllConnections.mockRejectedValueOnce(new Error('kv down'));
		expect((await run()).status).toBe(204);
		expect(sessions.deleteSessionTokenCookie).toHaveBeenCalledTimes(2);
	});

	it('still logs out when the media or the sessions cannot be cleaned up', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		deleted();
		list.mockRejectedValue(new Error('r2 down'));
		sessions.invalidateUserSessions.mockRejectedValueOnce(new Error('kv down'));

		expect((await run()).status).toBe(204);
		expect(sessions.deleteSessionTokenCookie).toHaveBeenCalled();
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});

	it('logs out and cleans the own media when the account is gone already', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		upstream.mockResolvedValue({
			error: { msg: 'resource not found' },
			response: new Response(null, { status: 404 })
		});

		expect((await run()).status).toBe(204);
		expect(list.mock.calls.map(([options]) => options.prefix)).toEqual(['people/7/']);
		expect(sessions.deleteSessionTokenCookie).toHaveBeenCalled();
		expect(error).toHaveBeenCalledWith(expect.stringContaining('may be left over'));
		error.mockRestore();
	});

	it.each([{ msg: 'no route' }, '404 page not found', undefined])(
		'ends nothing on a 404 that is not from the db-adapter: %s',
		async (body) => {
			upstream.mockResolvedValue({ error: body, response: new Response(null, { status: 404 }) });

			expect((await run()).status).toBe(404);
			expect(list).not.toHaveBeenCalled();
			expect(sessions.invalidateUserSessions).not.toHaveBeenCalled();
			expect(sessions.deleteSessionTokenCookie).not.toHaveBeenCalled();
		}
	);

	it('keeps everything when the database fails', async () => {
		upstream.mockResolvedValue({ error: {}, response: new Response(null, { status: 500 }) });

		expect((await run()).status).toBe(500);
		expect(list).not.toHaveBeenCalled();
		expect(sessions.deleteSessionTokenCookie).not.toHaveBeenCalled();
	});

	it('deletes nothing without a session or a session store', async () => {
		expect((await run(null)).status).toBe(401);
		expect((await run({ id: '7:a', userId: 7 }, null)).status).toBe(500);
		expect(upstream).not.toHaveBeenCalled();
	});
});
