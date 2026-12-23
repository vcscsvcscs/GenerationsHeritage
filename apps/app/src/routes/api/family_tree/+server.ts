import { jsonResponse } from '$lib/server/proxy';
import { error } from '@sveltejs/kit';
import { client } from '$lib/api/client';
import type { RequestEvent } from './$types';
import type { components } from '$lib/api/api.gen';

export async function GET(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return jsonResponse({ msg: 'Unauthorized' }, 401);
	}

	const response = await client.GET(
		event.url.searchParams.get('with_out_spouse') === 'false'
			? '/family-tree-with-spouses'
			: '/family-tree',
		{
			params: {
				header: { 'X-User-ID': event.locals.session.userId }
			}
		}
	);

	if (response.response.status !== 200) {
		return error(500, {
			message: response.error?.msg || 'Failed to fetch family tree'
		});
	}

	if (
		response.data === null ||
		response.data?.people === null ||
		response.data?.people === undefined ||
		response.data?.people.length === 0
	) {
		return error(500, {
			message: 'Family tree is empty'
		});
	}

	const graphToReturn: components['schemas']['FamilyTree'] = {
		people: [],
		relationships: response.data.relationships
	};
	for (const person of response.data.people) {
		const newPerson = person;

		if (newPerson.profile_picture !== null && newPerson.profile_picture !== undefined) {
			// profile_picture is returned unchanged
		}

		if (graphToReturn.people !== undefined) {
			graphToReturn.people.push(newPerson);
		}
	}

	return new Response(JSON.stringify(graphToReturn), {
		status: 200
	});
}
