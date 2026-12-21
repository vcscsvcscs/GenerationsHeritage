import { abortUpload, recipeUploads, startUpload } from '$lib/server/multipart';
import type { RequestEvent } from './$types';

/** Starts a chunked upload (see $lib/server/multipart). */
export const POST = (event: RequestEvent) => startUpload(event, recipeUploads);

/** Aborts a chunked upload and discards its uploaded parts. */
export const DELETE = (event: RequestEvent) => abortUpload(event, recipeUploads);
