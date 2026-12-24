import { client } from '$lib/api/client';

export type MediaScope = 'people' | 'recipes' | 'events';
/** People and recipes have numbers, life events have uuids. */
export type MediaId = number | string;

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const MEDIA_KEY_PATTERN = new RegExp(
	`^(?:(people|recipes)/(0|[1-9]\\d{0,15})|(events)/(${UUID}))/[0-9a-f-]{36}\\.[a-z0-9]{1,8}$`
);
const EVENT_ID = new RegExp(`^${UUID}$`);

export const isEventId = (id: unknown): id is string => typeof id === 'string' && EVENT_ID.test(id);

/** Parses a stored media key into its owning scope and entity id, or null when malformed. */
export function parseMediaKey(key: string): { scope: MediaScope; id: MediaId } | null {
	const match = MEDIA_KEY_PATTERN.exec(key);
	if (!match) return null;
	if (match[3]) return { scope: 'events', id: match[4] };
	const id = Number(match[2]);
	return Number.isSafeInteger(id) ? { scope: match[1] as MediaScope, id } : null;
}

/** Builds the `{scope}/{id}/` key prefix used for all media owned by one entity. */
export function mediaPrefix(scope: MediaScope, id: MediaId): string {
	return `${scope}/${id}`;
}

const DELETE_BATCH_SIZE = 1000;

/**
 * Deletes every object under `{scope}/{id}/` (trailing slash included, so `recipes/12/`
 * never matches `recipes/123/`). Lists with cursor pagination and deletes in batches of 1000.
 */
export async function deleteMediaPrefix(
	bucket: R2Bucket,
	scope: MediaScope,
	id: MediaId
): Promise<{ deleted: number }> {
	if (scope === 'events' ? !isEventId(id) : !Number.isSafeInteger(id) || Number(id) < 0) {
		throw new Error(`invalid media id: ${id}`);
	}
	const prefix = `${mediaPrefix(scope, id)}/`;
	let deleted = 0;
	let cursor: string | undefined;
	do {
		const page = await bucket.list({ prefix, cursor });
		const keys = page.objects.map((object) => object.key).filter((key) => key.startsWith(prefix));
		for (let i = 0; i < keys.length; i += DELETE_BATCH_SIZE) {
			const batch = keys.slice(i, i + DELETE_BATCH_SIZE);
			await bucket.delete(batch);
			deleted += batch.length;
		}
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor !== undefined);
	return { deleted };
}

/** Everything stored under `{scope}/{id}/`. */
export async function mediaObjects(
	bucket: R2Bucket,
	scope: MediaScope,
	id: MediaId
): Promise<R2Object[]> {
	const prefix = `${mediaPrefix(scope, id)}/`;
	const objects: R2Object[] = [];
	let cursor: string | undefined;
	do {
		const page = await bucket.list({ prefix, cursor });
		objects.push(...page.objects);
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor !== undefined);
	return objects;
}

/** Adds up the size of everything under `{scope}/{id}/`. */
export async function mediaUsage(
	bucket: R2Bucket,
	scope: MediaScope,
	id: MediaId
): Promise<number> {
	const objects = await mediaObjects(bucket, scope, id);
	return objects.reduce((bytes, object) => bytes + object.size, 0);
}

/** Deletes one object and returns the 204 response (or 500 on failure). */
export async function deleteMediaKey(bucket: R2Bucket, key: string): Promise<Response> {
	try {
		await bucket.delete(key);
	} catch (error) {
		console.error('Error deleting media', error);
		return json({ msg: 'failed to delete media' }, 500);
	}
	return new Response(null, { status: 204 });
}

/**
 * Runs best-effort media cleanup after a successful hard delete: via waitUntil when
 * available (else awaited). Never throws, so the delete response is unaffected.
 */
export async function cleanupMediaAfterHardDelete(
	platform: App.Platform | undefined,
	scope: MediaScope,
	id: MediaId
): Promise<void> {
	const bucket = platform?.env?.GH_MEDIA;
	if (!bucket) {
		console.error(`GH_MEDIA binding missing, ${scope}/${id}/ media not cleaned up`);
		return;
	}
	const cleanup = deleteMediaPrefix(bucket, scope, id).then(
		() => undefined,
		(error) => console.error(`Error cleaning up ${scope}/${id}/ media`, error)
	);
	const waitUntil = platform?.ctx?.waitUntil;
	if (typeof waitUntil === 'function') {
		platform!.ctx.waitUntil(cleanup);
	} else {
		await cleanup;
	}
}

/** JSON 401 for the media API, so fetch/XHR callers see an expired session instead of a login page. */
export function unauthenticated(): Response {
	return json({ msg: 'not authenticated' }, 401);
}

export function json(body: unknown, status: number): Response {
	return new Response(JSON.stringify(body), { status });
}

/**
 * Mirrors the db-adapter's CouldManagePersonUnknownAdmin: the owner always passes,
 * anyone else needs an Admin relationship. Returns an error response, or null when allowed.
 */
export async function requireManage(personId: number, userId: number): Promise<Response | null> {
	if (personId === userId) {
		return null;
	}

	let status: number;
	try {
		const admin = await client.GET('/admin/{id1}/{id2}', {
			params: {
				path: { id1: personId, id2: userId },
				header: { 'X-User-ID': userId }
			}
		});
		status = admin.response.status;
	} catch (error) {
		console.error('Error checking admin relationship', error);
		return json({ msg: 'permission check unavailable' }, 502);
	}

	if (status >= 200 && status < 300) {
		return null;
	}
	if (status === 401 || status === 403) {
		return json({ msg: 'user can not manage this person' }, 403);
	}
	if (status === 404) {
		return json({ msg: 'person not found' }, 404);
	}
	return json({ msg: 'permission check failed' }, 502);
}
