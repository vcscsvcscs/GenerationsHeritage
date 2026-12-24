import { themes } from '$lib/themes';

/** The chosen theme, empty if none was chosen in this browser. */
export const chosenTheme = $state({ name: '' });

/** Applies a theme and keeps it in this browser. Unknown names are ignored. */
export function applyTheme(name: string): boolean {
	if (!themes.includes(name)) return false;
	const oneYear = 60 * 60 * 24 * 365;
	window.localStorage.setItem('theme', name);
	document.cookie = `theme=${name}; max-age=${oneYear}; path=/; SameSite=Lax`;
	document.documentElement.setAttribute('data-theme', name);
	chosenTheme.name = name;
	return true;
}
