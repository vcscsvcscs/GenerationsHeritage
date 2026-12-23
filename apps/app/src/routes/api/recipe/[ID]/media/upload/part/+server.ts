import { recipeUploads, uploadPart } from '$lib/server/multipart';
import type { RequestEvent } from './$types';

export const PUT = (event: RequestEvent) => uploadPart(event, recipeUploads);
