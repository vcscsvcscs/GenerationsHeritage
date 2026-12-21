import { describe, expect, it } from 'vitest';
import {
	buildRecipeEntries,
	cleanList,
	groupRecipeEntries,
	isFavourite,
	recipeMediaUrls
} from './recipes';

describe('buildRecipeEntries', () => {
	const recipes = [
		{ Id: 1, Props: { name: 'Soup' } },
		{ Id: 2, Props: { name: 'Cake' } },
		{ Id: 3, Props: { name: 'Both' } },
		{ Props: { name: 'no id' } }
	];
	const relations = [
		{ Type: 'Created', StartId: 10, EndId: 1 },
		{ Type: 'Likes', StartId: 10, EndId: 2, Props: { favourite: true } },
		{ Type: 'Created', StartId: 10, EndId: 3 },
		{ Type: 'Likes', StartId: 10, EndId: 3, Props: { like_it: true } },
		{ Type: 'Likes', StartId: 99, EndId: 1, Props: { favourite: true } }
	];

	it('marks created and liked recipes for the person only', () => {
		const entries = buildRecipeEntries(recipes, relations, 10);
		expect(entries.map((e) => [e.id, e.created, e.likes])).toEqual([
			[1, true, null],
			[2, false, { favourite: true }],
			[3, true, { like_it: true }]
		]);
	});

	it('handles missing input', () => {
		expect(buildRecipeEntries(undefined, undefined, 1)).toEqual([]);
	});

	it('groups and detects favourites', () => {
		const entries = buildRecipeEntries(recipes, relations, 10);
		const { created, liked } = groupRecipeEntries(entries);
		expect(created.map((e) => e.id)).toEqual([1, 3]);
		expect(liked.map((e) => e.id)).toEqual([2]);
		expect(isFavourite(entries[1])).toBe(true);
		expect(isFavourite(entries[0])).toBe(false);
	});
});

describe('helpers', () => {
	it('collects photo urls', () => {
		expect(recipeMediaUrls({ photos: [{ url: '/a' }, {}, { url: '/b' }] })).toEqual(['/a', '/b']);
		expect(recipeMediaUrls({})).toEqual([]);
	});

	it('cleans lists', () => {
		expect(cleanList([' a ', '', '  ', 'b'])).toEqual(['a', 'b']);
	});
});
