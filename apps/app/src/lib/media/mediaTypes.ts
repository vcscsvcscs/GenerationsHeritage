import type { MediaKind } from './mediaLimits';

/** The only content types accepted for uploads, with the file extension stored for each. */
export const MEDIA_TYPE_EXTENSIONS: Readonly<Record<string, string>> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/gif': 'gif',
	'image/webp': 'webp',
	'image/avif': 'avif',
	'video/mp4': 'mp4',
	'video/webm': 'webm',
	'audio/mpeg': 'mp3',
	'audio/ogg': 'ogg',
	'audio/wav': 'wav',
	'audio/x-wav': 'wav',
	'audio/mp4': 'm4a',
	'audio/x-m4a': 'm4a',
	'audio/aac': 'aac',
	'audio/webm': 'weba',
	'audio/flac': 'flac'
};

/** Lowercases and strips parameters, e.g. `Image/PNG; charset=x` becomes `image/png`. */
export function normalizeContentType(contentType: string): string {
	return contentType.split(';')[0].trim().toLowerCase();
}

export function isAllowedMediaType(
	contentType: string,
	kind: MediaKind | null | undefined = null
): boolean {
	const type = normalizeContentType(contentType);
	return Object.hasOwn(MEDIA_TYPE_EXTENSIONS, type) && (!kind || type.startsWith('image/'));
}

/** Extension for an allowed type. Never derived from a client-supplied file name. */
export function extensionFor(contentType: string): string {
	return MEDIA_TYPE_EXTENSIONS[normalizeContentType(contentType)] ?? 'bin';
}

function acceptList(prefix: string): string {
	return Object.keys(MEDIA_TYPE_EXTENSIONS)
		.filter((type) => type.startsWith(prefix))
		.join(',');
}

export const ACCEPT_IMAGE = acceptList('image/');
export const ACCEPT_VIDEO = acceptList('video/');
export const ACCEPT_AUDIO = acceptList('audio/');
