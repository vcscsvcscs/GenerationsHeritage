import { describe, expect, it } from 'vitest';
import {
	categoriesOf,
	emptyFilter,
	filterRecipes,
	insertItems,
	moveItem,
	splitList,
	toLibrary,
	toMine,
	type LibraryRecipe,
	type RecipeFilter
} from './library';

const recipe = (id: number, props: LibraryRecipe['props']): LibraryRecipe => ({
	id,
	props,
	canEdit: false
});
const recipes = [
	recipe(1, { name: 'Lángos', category: 'Snack', ingredients: ['500 g flour'] }),
	recipe(2, { name: 'Beigli', category: 'Dessert', origin: 'Eger', ingredients: ['walnuts'] }),
	recipe(3, { name: 'Dumplings', category: ' dessert ', ingredients: ['plums', 'flour'] })
];
const mine = toMine([
	{ recipe: { Id: 1 }, created: true, relationship: null },
	{ recipe: { Id: 2 }, created: false, relationship: { Props: { like_it: true, rating: 4 } } }
]);
const ids = (filter: Partial<RecipeFilter>) =>
	filterRecipes(recipes, mine, { ...emptyFilter(), ...filter }).map(({ id }) => id);

describe('toLibrary and toMine', () => {
	it('leaves out entries without an id', () => {
		expect(toLibrary([{ recipe: {} }, { recipe: { Id: 7 }, can_edit: true }])).toEqual([
			{ id: 7, props: {}, canEdit: true, addedBy: undefined }
		]);
		expect(toLibrary(undefined)).toEqual([]);
		expect(toMine(null).size).toBe(0);
	});

	it('tells created, liked and rated apart', () => {
		expect(mine.get(1)).toEqual({ created: true, liked: false, rating: null });
		expect(mine.get(2)).toEqual({ created: false, liked: true, rating: 4 });
	});
});

describe('categoriesOf', () => {
	it('lists each category once', () => {
		expect(categoriesOf([...recipes, recipe(4, {})])).toEqual(['Dessert', 'Snack']);
	});
});

describe('filterRecipes', () => {
	it('shows the newest first', () => expect(ids({})).toEqual([3, 2, 1]));
	it('ignores accents and case', () => expect(ids({ query: 'LANGOS' })).toEqual([1]));
	it('needs every word, wherever it is', () => {
		expect(ids({ query: 'flour' })).toEqual([3, 1]);
		expect(ids({ query: 'flour plum' })).toEqual([3]);
		expect(ids({ query: 'eger' })).toEqual([2]);
	});
	it('filters by category however it was typed', () =>
		expect(ids({ category: 'Dessert' })).toEqual([3, 2]));
	it('filters by what the user did', () => {
		expect(ids({ view: 'mine' })).toEqual([1]);
		expect(ids({ view: 'liked' })).toEqual([2]);
	});
	it('sorts by name and rating without changing the list', () => {
		expect(ids({ sort: 'name' })).toEqual([2, 3, 1]);
		expect(ids({ sort: 'rating' })).toEqual([2, 3, 1]);
		expect(recipes.map(({ id }) => id)).toEqual([1, 2, 3]);
	});
});

describe('editing lists', () => {
	it('splits a pasted list and keeps amounts', () => {
		expect(splitList('- 2 eggs\r\n\n• 1.5 dl milk\n3) salt\n500 g flour')).toEqual([
			'2 eggs',
			'1.5 dl milk',
			'salt',
			'500 g flour'
		]);
	});
	it('replaces an empty row but keeps a filled one', () => {
		expect(insertItems(['a', '', 'c'], 1, ['x', 'y'])).toEqual(['a', 'x', 'y', 'c']);
		expect(insertItems(['a', 'b'], 0, ['x'])).toEqual(['a', 'x', 'b']);
	});
	it('moves within bounds only', () => {
		expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
		expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
	});
});
