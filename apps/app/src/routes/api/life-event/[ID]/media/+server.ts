import { deleteUploaded, eventUploads } from '$lib/server/multipart';
import type { RequestEvent } from './$types';

export const DELETE = (event: RequestEvent) => deleteUploaded(event, eventUploads);
