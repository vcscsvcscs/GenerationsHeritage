import { abortUpload, personUploads, startUpload } from '$lib/server/multipart';
import type { RequestEvent } from './$types';

/** Starts a chunked upload (see $lib/server/multipart). */
export const POST = (event: RequestEvent) => startUpload(event, personUploads);

/** Aborts a chunked upload and discards its uploaded parts. */
export const DELETE = (event: RequestEvent) => abortUpload(event, personUploads);
