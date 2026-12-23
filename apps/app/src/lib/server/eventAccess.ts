import { client } from '$lib/api/client';
import { requireCanEdit } from '$lib/server/recipeAccess';

const getEvent = (id: string, userId: number) =>
	client.GET('/life-event/{id}', { params: { path: { id }, header: { 'X-User-ID': userId } } });

/** Whether the user may see the life event, as decided by the db-adapter. Fails closed on errors. */
export async function canViewEvent(id: string, userId: number): Promise<boolean> {
	try {
		return (await getEvent(id, userId)).response.ok;
	} catch (error) {
		console.error('Error checking life event access', error);
		return false;
	}
}

/** Everyone who takes part may change the media, like the rest of the event. */
export const requireEditEvent = (id: string, userId: number): Promise<Response | null> =>
	requireCanEdit('life event', () => getEvent(id, userId));
