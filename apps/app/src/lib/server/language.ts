import type { Handle } from '@sveltejs/kit';
import { i18n } from '$lib/i18n';

/**
 * Sets the language of a request from its address. The only place that may call i18n.handle(): a
 * second one would take over the language of the whole app.
 */
export const languageHandle: Handle = i18n.handle();
