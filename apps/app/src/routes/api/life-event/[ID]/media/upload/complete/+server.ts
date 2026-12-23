import { completeUpload, eventUploads } from '$lib/server/multipart';
import type { RequestEvent } from './$types';

export const POST = (event: RequestEvent) => completeUpload(event, eventUploads);
