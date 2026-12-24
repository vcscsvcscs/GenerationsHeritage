import { error, redirect } from '@sveltejs/kit';
import type { components } from '$lib/api/api.gen';
import { client } from '$lib/api/client';
import { userHeader } from '$lib/server/proxy';
import type { LayoutServerLoad } from './$types';

/**
 * Loads the family tree for all pages behind the tabs. It must not depend on the url,
 * otherwise switching tabs would load it again.
 */
export const load: LayoutServerLoad = async ({ locals, fetch }) => {
	if (locals.session === null) redirect(302, '/login');

	const response = await fetch('/api/family_tree?with_out_spouse=false');
	if (!response.ok) {
		console.error('Could not load the family tree:', response.status, await response.text());
		error(response.status);
	}

	const settings = await client.GET('/settings', {
		params: { header: userHeader(locals.session.userId) }
	});

	return {
		settings: settings.data ?? {},
		id: Number(locals.session.userId),
		tree: (await response.json()) as components['schemas']['FamilyTree']
	};
};
