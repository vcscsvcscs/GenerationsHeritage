import type { KVNamespace } from '@cloudflare/workers-types';

// Lists of the store can miss what was written in the last minute, such as a new connection or a
// refreshed token. So ending connections also leaves a mark, which every request looks up by its key.

/** Longer than any connection lasts, in seconds. */
const MARK_TTL = 60 * 60 * 24 * 31;

const allKey = (userId: number) => `ended:${userId}`;
const oneKey = (userId: number, id: string) => `ended:${userId}:${id}`;

/** Ends every connection made until now. */
export async function markAllEnded(store: KVNamespace, userId: number): Promise<void> {
	await store.put(allKey(userId), String(Date.now()), { expirationTtl: MARK_TTL });
}

export async function markEnded(store: KVNamespace, userId: number, id: string): Promise<void> {
	await store.put(oneKey(userId, id), '1', { expirationTtl: MARK_TTL });
}

/** Until when all connections of the user were ended, in milliseconds. */
export const allEndedAt = async (store: KVNamespace, userId: number): Promise<number> =>
	Number((await store.get(allKey(userId))) ?? 0);

type Connected = { id: string; userId: number; connectedAt: number };

export async function hasEnded(
	store: KVNamespace,
	{ id, userId, connectedAt }: Connected
): Promise<boolean> {
	const [endedAt, one] = await Promise.all([
		allEndedAt(store, userId),
		store.get(oneKey(userId, id))
	]);
	// Also without a time, which every connection has.
	return one !== null || !(connectedAt > endedAt);
}
