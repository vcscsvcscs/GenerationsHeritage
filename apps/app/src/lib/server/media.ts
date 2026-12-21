import { client } from '$lib/api/client';

export type MediaScope = 'people' | 'recipes';

export const MEDIA_KEY_PATTERN =
	/^(people|recipes)\/(0|[1-9]\d{0,15})\/[0-9a-f-]{36}\.[a-z0-9]{1,8}$/;

/** Parses a stored media key into its owning scope and entity id, or null when malformed. */
export function parseMediaKey(key: string): { scope: MediaScope; id: number } | null {
	const match = MEDIA_KEY_PATTERN.exec(key);
	if (!match) return null;
	const id = Number(match[2]);
	return Number.isSafeInteger(id) ? { scope: match[1] as MediaScope, id } : null;
}

/** Builds the `{scope}/{id}/` key prefix used for all media owned by one entity. */
export function mediaPrefix(scope: MediaScope, id: number): string {
	return `${scope}/${id}`;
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
