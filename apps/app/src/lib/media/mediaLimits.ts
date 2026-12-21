/** Hard per-file ceiling for uploads. Deliberate: this is an archive, not a video platform. */
export const MAX_UPLOAD_SIZE = 300 * 1024 * 1024;
export const MAX_UPLOAD_SIZE_LABEL = '300 MB';
/** Image-only uploads (profile pictures, recipe photos) get a much smaller ceiling. */
export const MAX_PROFILE_PICTURE_SIZE = 25 * 1024 * 1024;
export const MAX_IMAGE_SIZE_LABEL = '25 MB';

/**
 * Restricts an upload to images and applies the image ceiling. `profile_picture` is chosen by
 * the client for people; recipes are always `image` (set by the server, never sent).
 */
export type MediaKind = 'profile_picture' | 'image';

export function isMediaKind(kind: unknown): kind is MediaKind {
	return kind === 'profile_picture' || kind === 'image';
}

export function maxUploadSize(kind: MediaKind | null | undefined): number {
	return kind ? MAX_PROFILE_PICTURE_SIZE : MAX_UPLOAD_SIZE;
}

/**
 * Size of every chunk except the last. Requests to the Worker are capped at 100 MB, so a
 * large file is split. R2 needs equal-sized non-final parts of at least 5 MiB.
 */
export const UPLOAD_PART_SIZE = 10 * 1024 * 1024;

export function uploadPartCount(size: number): number {
	return Math.ceil(size / UPLOAD_PART_SIZE);
}

/** Exact byte length of the given 1-based part of a file of `size` bytes. */
export function uploadPartLength(size: number, partNumber: number): number {
	return Math.min(UPLOAD_PART_SIZE, size - (partNumber - 1) * UPLOAD_PART_SIZE);
}
