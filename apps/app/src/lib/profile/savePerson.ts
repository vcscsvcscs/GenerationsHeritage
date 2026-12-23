import type { components } from '$lib/api/api.gen';
import { savePatch } from '$lib/api/savePatch';

export function savePerson(
	personId: string | number | undefined,
	draft: components['schemas']['PersonProperties']
): Promise<string | null> {
	return savePatch(`/api/person/${personId}`, draft, 'person');
}
