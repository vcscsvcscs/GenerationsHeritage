import type { components } from '$lib/api/api.gen';
import { file_too_large, unsupported_file_type, upload_failed } from '$lib/paraglide/messages';

const MEDIA_URL_PREFIX = '/api/media/';

export type MediaTarget = { type: 'person' | 'recipe'; id: string | number };

function mediaEndpoint(target: MediaTarget): string {
	return `/api/${target.type}/${target.id}/media`;
}

export async function uploadMedia(
	target: MediaTarget,
	file: File,
	kind?: 'profile_picture'
): Promise<string> {
	const body = new FormData();
	body.append('file', file);

	let response: Response;
	try {
		response = await fetch(`${mediaEndpoint(target)}${kind ? `?kind=${kind}` : ''}`, {
			method: 'POST',
			body
		});
	} catch (e) {
		console.error('Error uploading media', e);
		throw new Error(upload_failed());
	}

	if (!response.ok) {
		throw new Error(
			response.status === 413
				? file_too_large()
				: response.status === 415
					? unsupported_file_type()
					: upload_failed()
		);
	}

	return ((await response.json()) as { url: string }).url;
}

export async function deleteMedia(target: MediaTarget, url: string): Promise<void> {
	if (!url.startsWith(MEDIA_URL_PREFIX)) return;

	const key = encodeURIComponent(url.slice(MEDIA_URL_PREFIX.length));
	try {
		const response = await fetch(`${mediaEndpoint(target)}?key=${key}`, {
			method: 'DELETE'
		});
		if (!response.ok) console.error('Error deleting media, status:', response.status);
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
