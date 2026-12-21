import type { Map as MapLibreMap, MapOptions } from 'maplibre-gl';
// Used as it is: it is bundled already, and minifying it again breaks it.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

const STYLES = {
	light: 'https://tiles.openfreemap.org/styles/bright',
	dark: 'https://tiles.openfreemap.org/styles/dark'
};
const DARK_THEMES = ['dark', 'synthwave', 'coffee', 'dracula'];

export type Scheme = keyof typeof STYLES;

function currentScheme(): Scheme {
	const theme = document.documentElement.getAttribute('data-theme');
	const dark = theme
		? DARK_THEMES.includes(theme)
		: matchMedia('(prefers-color-scheme: dark)').matches;
	return dark ? 'dark' : 'light';
}

export type CreatedMap = {
	map: MapLibreMap;
	maplibre: typeof import('maplibre-gl');
	destroy: () => void;
};

/**
 * Creates a globe that follows the theme of the page. The library is only loaded when a map is shown.
 * `onStyle` runs whenever a style is ready, also after the theme changed, which removes added layers.
 */
export async function createMap(
	container: HTMLElement,
	options: Omit<MapOptions, 'container' | 'style'>,
	onStyle: (map: MapLibreMap, scheme: Scheme) => void = () => {}
): Promise<CreatedMap> {
	const maplibre = await import('maplibre-gl');
	maplibre.setWorkerUrl(workerUrl);

	let scheme = currentScheme();
	const map = new maplibre.Map({ container, style: STYLES[scheme], ...options });
	map.on('style.load', () => {
		map.setProjection({ type: 'globe' });
		onStyle(map, scheme);
	});

	const follow = () => {
		const next = currentScheme();
		if (next === scheme) return;
		scheme = next;
		map.setStyle(STYLES[scheme], { diff: false });
	};
	const observer = new MutationObserver(follow);
	observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
	const media = matchMedia('(prefers-color-scheme: dark)');
	media.addEventListener('change', follow);

	return {
		map,
		maplibre,
		destroy: () => {
			observer.disconnect();
			media.removeEventListener('change', follow);
			map.remove();
		}
	};
}
