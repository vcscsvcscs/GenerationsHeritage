import type { Handle, RequestEvent } from '@sveltejs/kit';
import { client } from '$lib/api/client';
import { i18n } from '$lib/i18n';
import { isAvailableLanguageTag, type AvailableLanguageTag } from '$lib/paraglide/runtime';
import { languageHandle } from '$lib/server/language';
import { userHeader } from '$lib/server/proxy';
import { mcpEnv } from './paths';

async function chooseLanguage(event: RequestEvent): Promise<AvailableLanguageTag> {
	if (event.locals.session) {
		try {
			const settings = await client.GET('/settings', {
				params: { header: userHeader(event.locals.session.userId) }
			});
			if (settings.data?.language) return settings.data.language;
		} catch (error) {
			console.error('Could not read the language of the consent page', error);
		}
	}
	// That of the last page in this browser.
	const last = event.cookies.get('paraglide_lang');
	return isAvailableLanguageTag(last) ? last : i18n.config.defaultLanguageTag;
}

/**
 * Every other page has its language in the address. MCP clients open the consent page without one,
 * which would always be Hungarian. Comes after the login, as the account knows the language.
 */
export const consentLanguageHandle: Handle = async ({ event, resolve }) => {
	if (event.route.id !== '/authorize' || !mcpEnv(event.platform)) return resolve(event);

	const url = new URL(event.url);
	// Not resolveRoute, which leaves this page out.
	url.pathname = i18n.strategy.getLocalisedPath(url.pathname, await chooseLanguage(event));
	return languageHandle({
		event: Object.create(event, { url: { value: url } }),
		// The page itself has to see the real address.
		resolve: (_localised, options) => resolve(event, options)
	});
};
