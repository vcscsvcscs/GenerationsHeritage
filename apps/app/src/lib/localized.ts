import { i18n } from '$lib/i18n';
import { languageTag } from '$lib/paraglide/runtime';

/** The path of a page in the current language, for `goto`. Links get it on their own. */
export const localized = (path: string): string => i18n.resolveRoute(path, languageTag());
