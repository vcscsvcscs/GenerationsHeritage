const KEY = 'tree-names';

/** Whether the names stand below the pictures of the tree, or only appear while pointing at them. */
export const nameDisplay = $state({ below: true });

/** Without a pointer that can hover the names could not be seen otherwise, so they stay below. */
export function restoreNameDisplay(): void {
	nameDisplay.below =
		window.localStorage.getItem(KEY) !== 'hover' || !window.matchMedia('(hover: hover)').matches;
}

export function showNamesBelow(below: boolean): void {
	nameDisplay.below = below;
	window.localStorage.setItem(KEY, below ? 'below' : 'hover');
}
