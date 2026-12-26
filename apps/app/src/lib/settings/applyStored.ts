import type { components } from '$lib/api/api.gen';
import { languageTag } from '$lib/paraglide/runtime';
import { applyTheme } from '$lib/settings/theme.svelte';
import { switchToLanguage } from '$lib/switchToLanguage';

let applied = false;

/**
 * Brings the language and theme saved on the account to this browser. Only once per page load:
 * later changes are made in this browser, and the loaded settings are older than them.
 */
export function applyStoredSettings(settings: components['schemas']['UserSettings']): void {
	if (applied) return;
	applied = true;
	if (settings.theme) applyTheme(settings.theme);
	if (settings.language && settings.language !== languageTag()) switchToLanguage(settings.language);
}
