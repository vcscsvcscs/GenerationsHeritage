import type { KVNamespace } from '@cloudflare/workers-types';
import { describe, expect, it, vi } from 'vitest';
import {
	createSession,
	invalidateUserSessions,
	rememberNotice,
	validateSessionToken
} from './session';

/** A KV namespace that lists in pages of two. */
function fakeKV(keys: string[] = []) {
	const stored = new Map<string, string>(keys.map((key) => [key, '{}']));
	const kv = {
		get: vi.fn(async (key: string) => {
			const value = stored.get(key);
			return value === undefined ? null : JSON.parse(value);
		}),
		put: vi.fn(async (key: string, value: string) => void stored.set(key, value)),
		delete: vi.fn(async (key: string) => void stored.delete(key)),
		list: vi.fn(async ({ prefix, cursor }: { prefix: string; cursor?: string }) => {
			// The cursor is the last key of the page before, so deleting does not shift the pages.
			const rest = [...stored.keys()]
				.filter((key) => key.startsWith(prefix) && key > (cursor ?? ''))
				.sort();
			const page = rest.slice(0, 2);
			return {
				keys: page.map((name) => ({ name })),
				list_complete: page.length === rest.length,
				cursor: page.at(-1)
			};
		})
	};
	return { kv: kv as unknown as KVNamespace, mocks: kv, stored };
}

describe('invalidateUserSessions', () => {
	it('deletes every session of the user, across pages, and no one else’s', async () => {
		const { kv, mocks, stored } = fakeKV(['1:a', '1:b', '1:c', '1:d', '1:e', '11:a', '2:a']);

		await invalidateUserSessions(1, kv);

		expect([...stored.keys()]).toEqual(['11:a', '2:a']);
		expect(mocks.list).toHaveBeenCalledTimes(3);
	});

	it('works without any session', async () => {
		const { kv, mocks } = fakeKV();
		await invalidateUserSessions(1, kv);
		expect(mocks.delete).not.toHaveBeenCalled();
	});
});

describe('validateSessionToken', () => {
	it('does not write the session back, which could revive one that was just ended', async () => {
		const { kv, mocks } = fakeKV();
		await createSession('1:a', 1, kv);
		mocks.put.mockClear();

		expect(await validateSessionToken('1:a', kv)).toMatchObject({ userId: 1 });
		expect(mocks.put).not.toHaveBeenCalled();
	});
});

describe('rememberNotice', () => {
	it('keeps the lifetime of the session', async () => {
		const { kv, mocks } = fakeKV();
		const session = { id: '1:a', userId: 1, expiresAt: Date.now() + 100_000 };

		await rememberNotice(session, 'v2', kv);

		expect(mocks.put).toHaveBeenCalledWith(
			'1:a',
			JSON.stringify({ ...session, noticeVersion: 'v2' }),
			{ expirationTtl: 100 }
		);
	});

	it('gives a nearly expired session the shortest life KV takes', async () => {
		const { kv, mocks } = fakeKV();
		await rememberNotice({ id: '1:a', userId: 1, expiresAt: Date.now() }, 'v2', kv);
		expect(mocks.put.mock.calls[0]).toContainEqual({ expirationTtl: 60 });
	});
});
