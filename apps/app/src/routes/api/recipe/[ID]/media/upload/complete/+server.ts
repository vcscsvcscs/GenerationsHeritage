import { completeUpload, recipeUploads } from '$lib/server/multipart';
import type { RequestEvent } from './$types';

export const POST = (event: RequestEvent) => completeUpload(event, recipeUploads);
