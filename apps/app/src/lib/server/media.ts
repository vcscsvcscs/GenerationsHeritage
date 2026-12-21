import { v4 as uuidv4 } from 'uuid';
import { client } from '$lib/api/client';

export type MediaScope = 'people' | 'recipes';

export const MEDIA_KEY_PATTERN = /^(people|recipes)\/(\d+)\/[0-9a-f-]{36}\.[a-z0-9]{1,8}$/;

export const MAX_MEDIA_SIZE = 25 * 1024 * 1024;

const ALLOWED_TYPE = /^(image|video|audio)\/(?!svg)[\w.+-]+$/;

/** Parses a stored media key into its owning scope and entity id, or null when malformed. */
export function parseMediaKey(key: string): { scope: MediaScope; id: number } | null {
	const match = MEDIA_KEY_PATTERN.exec(key);
	if (!match) return null;
	return { scope: match[1] as MediaScope, id: Number(match[2]) };
}

/** Builds the `{scope}/{id}/` key prefix used for all media owned by one entity. */
export function mediaPrefix(scope: MediaScope, id: number): string {
	return `${scope}/${id}`;
}

/**
 * Reads and validates a multipart upload (size, presence, type). Returns the file,
 * or an error response to hand back to the client.
 */
export async function parseAndValidateUpload(
	request: Request,
	{ imageOnly = false }: { imageOnly?: boolean } = {}
): Promise<{ file: File } | { error: Response }> {
	if (Number(request.headers.get('content-length')) > MAX_MEDIA_SIZE + 1024 * 1024) {
		return { error: json({ msg: 'file too large' }, 413) };
	}

	let file: FormDataEntryValue | null;
	try {
		file = (await request.formData()).get('file');
	} catch {
		return { error: json({ msg: 'invalid multipart body' }, 400) };
	}

	if (!(file instanceof File) || file.size === 0) {
		return { error: json({ msg: 'file is missing' }, 400) };
	}
	if (!ALLOWED_TYPE.test(file.type) || (imageOnly && !/^image\//.test(file.type))) {
		return { error: json({ msg: 'unsupported media type' }, 415) };
	}
	if (file.size > MAX_MEDIA_SIZE) {
		return { error: json({ msg: 'file too large' }, 413) };
	}
	return { file };
}

/** Stores a validated file under `{prefix}/{uuid}.{ext}` and returns the 201 response. */
export async function storeMedia(bucket: R2Bucket, prefix: string, file: File): Promise<Response> {
	const extension = /\.([a-z0-9]{1,8})$/i.exec(file.name)?.[1].toLowerCase() ?? 'bin';
	const key = `${prefix}/${uuidv4()}.${extension}`;
	try {
		await bucket.put(key, file, { httpMetadata: { contentType: file.type } });
	} catch (error) {
		console.error('Error storing media', error);
		return json({ msg: 'failed to store media' }, 500);
	}
	return json({ url: `/api/media/${key}`, key }, 201);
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
