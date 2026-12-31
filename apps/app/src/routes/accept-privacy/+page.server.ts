import { fail, redirect } from '@sveltejs/kit';
import { client } from '$lib/api/client';
import { i18n } from '$lib/i18n';
import { accept_notice_required, error_generic } from '$lib/paraglide/messages';
import { languageTag } from '$lib/paraglide/runtime';
import { NOTICE_VERSION } from '$lib/privacy/version';
import { userHeader } from '$lib/server/proxy';
import { takeReturnTarget } from '$lib/server/returnTo';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	if (locals.session === null) redirect(302, '/login');

	const settings = await client.GET('/settings', {
		params: { header: userHeader(locals.session.userId) }
	});
	if (settings.data?.notice_version === NOTICE_VERSION)
		redirect(302, takeReturnTarget(cookies) ?? i18n.resolveRoute('/', languageTag()));

	// For deleting the account, which does not need the notice to be accepted.
	const managed = await client.GET('/managed_profiles', {
		params: { header: userHeader(locals.session.userId) }
	});

	return { managed: managed.data ? (managed.data.managed ?? []) : null };
};

export const actions: Actions = {
	default: async ({ locals, request, cookies }) => {
		if (locals.session === null) redirect(303, '/login');
		if ((await request.formData()).get('accept_notice') !== 'on') {
			return fail(400, { message: accept_notice_required() });
		}

		const saved = await client.PATCH('/settings', {
			params: { header: userHeader(locals.session.userId) },
			body: { notice_version: NOTICE_VERSION }
		});
		if (!saved.response.ok) {
			console.error('Could not save the accepted privacy notice', saved.response.status);
			return fail(502, { message: error_generic() });
		}
		redirect(303, takeReturnTarget(cookies) ?? i18n.resolveRoute('/', languageTag()));
	}
};
