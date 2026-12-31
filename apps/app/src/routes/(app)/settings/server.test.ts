import { beforeEach, describe, expect, it, vi } from 'vitest';

const { GET, connections, invalidateUserSessions, invalidateSession, deleteSessionTokenCookie } =
	vi.hoisted(() => ({
		GET: vi.fn(),
		connections: {
			listConnections: vi.fn(async () => null as unknown[] | null),
			endConnection: vi.fn(),
			endAllConnections: vi.fn()
		},
		invalidateUserSessions: vi.fn(),
		invalidateSession: vi.fn(),
		deleteSessionTokenCookie: vi.fn()
	}));
vi.mock('$lib/api/client', () => ({ client: { GET } }));
vi.mock('$lib/server/mcp/connections', () => connections);
vi.mock('$lib/server/session', () => ({
	invalidateUserSessions,
	invalidateSession,
	deleteSessionTokenCookie
}));

import { actions, load } from './+page.server';

const session = { id: '7:a', userId: 7 };
const bucket = {
	list: vi
		.fn()
		.mockResolvedValueOnce({ objects: [{ size: 10 }], truncated: true, cursor: 'next' })
		.mockResolvedValueOnce({ objects: [{ size: 5 }], truncated: false })
};

const loadPage = (locals: object = { session }) =>
	load({ locals, platform: { env: { GH_MEDIA: bucket } } } as never);

beforeEach(() => vi.clearAllMocks());

describe('settings load', () => {
	it('adds up every page of the own media', async () => {
		GET.mockResolvedValue({ data: { Props: { limit: 100 } }, response: { ok: true } });

		expect(await loadPage()).toEqual({
			storage: { used: 15, limit: 100 },
			connections: null
		});
		expect(bucket.list).toHaveBeenNthCalledWith(1, { prefix: 'people/7/', cursor: undefined });
		expect(bucket.list).toHaveBeenNthCalledWith(2, { prefix: 'people/7/', cursor: 'next' });
	});

	it('shows the page even when the storage cannot be read', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		GET.mockRejectedValue(new Error('down'));
		bucket.list.mockResolvedValue({ objects: [], truncated: false });
		expect(await loadPage()).toEqual({ storage: null, connections: null });
	});

	it('shows the connected apps, or that they could not be read', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		connections.listConnections.mockResolvedValueOnce([]);
		expect((await loadPage())!.connections).toMatchObject({ list: [] });
		connections.listConnections.mockRejectedValueOnce(new Error('kv down'));
		expect((await loadPage())!.connections).toMatchObject({ list: null });
	});

	it('sends visitors to the login', async () => {
		await expect(loadPage({ session: null })).rejects.toMatchObject({ location: '/login' });
	});
});

describe('log out everywhere', () => {
	const run = (current: object | null) =>
		actions.logoutEverywhere({
			locals: { session: current },
			platform: { env: { GH_SESSIONS: 'kv' } }
		} as never);

	it('ends every session and the cookie', async () => {
		await expect(run(session)).rejects.toMatchObject({ status: 303, location: '/login' });
		expect(invalidateSession).toHaveBeenCalledWith('7:a', 'kv');
		expect(invalidateUserSessions).toHaveBeenCalledWith(7, 'kv');
		expect(deleteSessionTokenCookie).toHaveBeenCalled();
	});

	it('disconnects the apps too, and says when that failed', async () => {
		await expect(run(session)).rejects.toMatchObject({ location: '/login' });
		expect(connections.endAllConnections).toHaveBeenCalledWith(expect.anything(), 7);

		vi.spyOn(console, 'error').mockImplementation(() => {});
		connections.endAllConnections.mockRejectedValueOnce(new Error('kv down'));
		expect(await run(session)).toMatchObject({ status: 500 });
		expect(deleteSessionTokenCookie).toHaveBeenCalledTimes(1);
	});

	it('does nothing without a session', async () => {
		await expect(run(null)).rejects.toMatchObject({ location: '/login' });
		expect(invalidateUserSessions).not.toHaveBeenCalled();
	});
});

describe('disconnecting one app', () => {
	const run = (id: string, current: object | null = session) =>
		actions.disconnect({
			locals: { session: current },
			platform: { env: {} },
			request: new Request('http://x', { method: 'POST', body: new URLSearchParams({ id }) })
		} as never);

	it('ends that connection of the user', async () => {
		expect(await run('abc_-1')).toEqual({ disconnected: 'abc_-1' });
		expect(connections.endConnection).toHaveBeenCalledWith({ env: {} }, 7, 'abc_-1');
	});

	it('refuses what is not an id, and visitors', async () => {
		expect(await run('8:abc')).toMatchObject({ status: 400 });
		await expect(run('abc', null)).rejects.toMatchObject({ location: '/login' });
		expect(connections.endConnection).not.toHaveBeenCalled();
	});
});
