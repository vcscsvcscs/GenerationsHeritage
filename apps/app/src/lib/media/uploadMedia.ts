import type { components } from '$lib/api/api.gen';
import {
	file_empty,
	file_too_large,
	session_expired,
	unsupported_file_type,
	upload_failed
} from '$lib/paraglide/messages';

import { maxUploadSize } from './mediaLimits';
import { isAllowedMediaType } from './mediaTypes';

const MEDIA_URL_PREFIX = '/api/media/';

/** Uploads a file for the owning entity and resolves with its stored media url. */
export type UploadFn = (
	file: File,
	onProgress?: (fraction: number) => void,
	signal?: AbortSignal
) => Promise<string>;

export type MediaTarget = { type: 'person' | 'recipe' | 'life-event'; id: string | number };

function mediaEndpoint(target: MediaTarget): string {
	return `/api/${target.type}/${target.id}/media`;
}
/** Attempts per part (the first try plus retries). */
const PART_ATTEMPTS = 3;
const RETRY_DELAY_MS = 500;
/** A part is aborted (and retried) after this long without any upload progress. */
const STALL_TIMEOUT_MS = 60 * 1000;

class UploadError extends Error {
	constructor(
		message: string,
		readonly retryable: boolean
	) {
		super(message);
	}
}

/** Thrown when the caller aborts the upload through its AbortSignal. */
export class UploadCancelledError extends Error {
	constructor() {
		super('Upload cancelled');
	}
}

function failure(status: number): UploadError {
	if (status === 401) return new UploadError(session_expired(), false);
	return new UploadError(
		status === 413 ? file_too_large() : status === 415 ? unsupported_file_type() : upload_failed(),
		status === 408 || status === 429 || status >= 500
	);
}

/** Maps a non-ok or redirected (e.g. to the login page) response to an error. */
function checkResponse(response: Response): void {
	if (response.redirected) throw new UploadError(session_expired(), false);
	if (!response.ok) throw failure(response.status);
}

async function readJson<T>(response: Response): Promise<T> {
	try {
		return (await response.json()) as T;
	} catch (e) {
		console.error('Unexpected upload response', e);
		throw new UploadError(upload_failed(), false);
	}
}

async function requestJson(
	path: string,
	method: string,
	payload?: unknown,
	signal?: AbortSignal
): Promise<Response> {
	try {
		return await fetch(path, {
			method,
			signal,
			...(payload !== undefined && {
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			})
		});
	} catch (e) {
		if (signal?.aborted) throw new UploadCancelledError();
		console.error('Error uploading media', e);
		throw new UploadError(upload_failed(), true);
	}
}

type UploadedPart = { partNumber: number; etag: string };

function putPart(
	url: string,
	chunk: Blob,
	onProgress: (loaded: number) => void,
	signal?: AbortSignal
): Promise<UploadedPart> {
	return new Promise((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		let stalled = false;
		let stallTimer: ReturnType<typeof setTimeout> | undefined;
		const armStallTimer = () => {
			clearTimeout(stallTimer);
			stallTimer = setTimeout(() => {
				stalled = true;
				xhr.abort();
			}, STALL_TIMEOUT_MS);
		};
		const onAbort = () => xhr.abort();
		const done = () => {
			clearTimeout(stallTimer);
			signal?.removeEventListener('abort', onAbort);
		};
		xhr.open('PUT', url);
		xhr.setRequestHeader('Content-Type', 'application/octet-stream');
		xhr.upload.onloadstart = armStallTimer;
		xhr.upload.onprogress = (e) => {
			armStallTimer();
			if (e.lengthComputable) onProgress(e.loaded);
		};
		xhr.onload = () => {
			done();
			if (xhr.responseURL.includes('/login')) {
				reject(new UploadError(session_expired(), false));
			} else if (xhr.status >= 200 && xhr.status < 300) {
				try {
					const part = JSON.parse(xhr.responseText) as UploadedPart;
					if (typeof part.etag !== 'string') throw new Error('missing etag');
					resolve(part);
				} catch {
					reject(new UploadError(upload_failed(), false));
				}
			} else {
				console.error('Error uploading part, status:', xhr.status);
				reject(failure(xhr.status));
			}
		};
		xhr.onerror = () => {
			done();
			reject(new UploadError(upload_failed(), true));
		};
		xhr.onabort = () => {
			done();
			reject(
				signal?.aborted ? new UploadCancelledError() : new UploadError(upload_failed(), stalled)
			);
		};
		signal?.addEventListener('abort', onAbort);
		armStallTimer();
		xhr.send(chunk);
	});
}

/** Runs `attempt` up to PART_ATTEMPTS times while it fails with a retryable error. */
async function withRetry<T>(
	attempt: () => Promise<T>,
	signal?: AbortSignal,
	onRetry?: () => void
): Promise<T> {
	for (let n = 1; ; n++) {
		try {
			return await attempt();
		} catch (e) {
			onRetry?.();
			if (!(e instanceof UploadError) || !e.retryable || n >= PART_ATTEMPTS) throw e;
			await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * n));
			if (signal?.aborted) throw new UploadCancelledError();
		}
	}
}

const putPartWithRetry = (
	url: string,
	chunk: Blob,
	onProgress: (loaded: number) => void,
	signal?: AbortSignal
) =>
	withRetry(
		() => putPart(url, chunk, onProgress, signal),
		signal,
		() => onProgress(0)
	);

/** Complete is idempotent on the server, so a lost response can safely be retried. */
async function complete(url: string, parts: UploadedPart[]): Promise<string> {
	return withRetry(async () => {
		const done = await requestJson(url, 'POST', { parts });
		checkResponse(done);
		return (await readJson<{ url: string }>(done)).url;
	});
}

/**
 * Uploads in chunks through the Worker (a single request body is capped at 100 MB), up to
 * 300 MB (25 MB for profile pictures). Parts go one after another; any failure or cancellation
 * aborts the multipart upload on the server.
 */
export async function uploadMedia(
	target: MediaTarget,
	file: File,
	kind?: 'profile_picture',
	onProgress?: (fraction: number) => void,
	signal?: AbortSignal
): Promise<string> {
	// Recipes only take images, with the same ceiling as profile pictures (the server enforces it).
	const effectiveKind = target.type === 'recipe' ? 'image' : kind;
	if (file.size <= 0) throw new Error(file_empty());
	if (file.size > maxUploadSize(effectiveKind)) throw new Error(file_too_large());
	if (!isAllowedMediaType(file.type, effectiveKind)) throw new Error(unsupported_file_type());
	if (signal?.aborted) throw new UploadCancelledError();

	const base = `${mediaEndpoint(target)}/upload`;
	const init = await requestJson(
		base,
		'POST',
		{ contentType: file.type, size: file.size, ...(kind && { kind }) },
		signal
	);
	checkResponse(init);

	const { key, uploadId, partSize, partCount } = await readJson<{
		key: string;
		uploadId: string;
		partSize: number;
		partCount: number;
	}>(init);
	const query = new URLSearchParams({ key, uploadId, size: String(file.size) });
	if (kind) query.set('kind', kind);

	let url: string;
	let completing = false;
	try {
		const parts: UploadedPart[] = [];
		for (let partNumber = 1; partNumber <= partCount; partNumber++) {
			if (signal?.aborted) throw new UploadCancelledError();
			const start = (partNumber - 1) * partSize;
			const chunk = file.slice(start, Math.min(start + partSize, file.size));
			const partQuery = new URLSearchParams(query);
			partQuery.set('partNumber', String(partNumber));
			const part = await putPartWithRetry(
				`${base}/part?${partQuery}`,
				chunk,
				(loaded) => onProgress?.(Math.min(start + loaded, file.size) / file.size),
				signal
			);
			parts.push({ partNumber: part.partNumber, etag: part.etag });
			onProgress?.(Math.min(start + partSize, file.size) / file.size);
		}

		if (signal?.aborted) throw new UploadCancelledError();
		completing = true;
		url = await complete(`${base}/complete?${query}`, parts);
	} catch (e) {
		await requestJson(`${base}?${new URLSearchParams({ key, uploadId })}`, 'DELETE').catch(
			() => undefined
		);
		// The final response may have been lost after the object was assembled.
		if (completing) await deleteMedia(target, `${MEDIA_URL_PREFIX}${key}`);
		throw e;
	}

	// Cancelled while the server was assembling the object: it now exists, so remove it again.
	if (signal?.aborted) {
		await deleteMedia(target, url);
		throw new UploadCancelledError();
	}
	return url;
}

export async function deleteMedia(target: MediaTarget, url: string): Promise<void> {
	if (!url.startsWith(MEDIA_URL_PREFIX)) return;

	const key = encodeURIComponent(url.slice(MEDIA_URL_PREFIX.length));
	try {
		const response = await fetch(`${mediaEndpoint(target)}?key=${key}`, {
			method: 'DELETE'
		});
		if (response.redirected || !response.ok) {
			console.error('Error deleting media, status:', response.status);
		}
	} catch (e) {
		console.error('Error deleting media', e);
	}
}

/** Deletes every url in `urls` that is not in `referenced`. */
export async function deleteUnreferencedMedia(
	target: MediaTarget,
	urls: Iterable<string>,
	referenced: Iterable<string | null | undefined>
): Promise<void> {
	const keep = new Set(referenced);
	await Promise.all(
		[...new Set(urls)].filter((url) => !keep.has(url)).map((url) => deleteMedia(target, url))
	);
}

/** All media urls a person currently references (profile picture, photos, videos, audios). */
export function personMediaUrls(
	person: components['schemas']['PersonProperties']
): (string | null | undefined)[] {
	return [
		person.profile_picture,
		...[person.photos, person.videos, person.audios].flatMap((items) =>
			(items ?? []).map((item) => item.url)
		)
	];
}
