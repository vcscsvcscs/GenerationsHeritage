import type { CookbookEntry, RecipeEntry, RecipeProperties } from './model';

/** A recipe as the list shows it. */
export type LibraryRecipe = {
	id: number;
	props: RecipeProperties;
	canEdit: boolean;
	/** Whoever brought it into the family cookbook. */
	addedBy?: CookbookEntry['added_by'];
};

/** What the user has to do with a recipe. */
export type Mine = { created: boolean; liked: boolean; rating: number | null };

export const VIEWS = ['all', 'mine', 'liked'] as const;
export const SORTS = ['newest', 'name', 'rating'] as const;

export type RecipeFilter = {
	view: (typeof VIEWS)[number];
	query: string;
	/** Empty for every category. */
	category: string;
	sort: (typeof SORTS)[number];
};

export const emptyFilter = (): RecipeFilter => ({
	view: 'all',
	query: '',
	category: '',
	sort: 'newest'
});

/** Ignores case and accents, so that "langos" finds "Lángos". */
const plain = (text: string | null | undefined): string =>
	(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export const toLibrary = (
	entries: (CookbookEntry | RecipeEntry)[] | null | undefined
): LibraryRecipe[] =>
	(entries ?? []).flatMap((entry) =>
		entry.recipe?.Id === undefined
			? []
			: [
					{
						id: entry.recipe.Id,
						props: entry.recipe.Props ?? {},
						canEdit: entry.can_edit === true,
						addedBy: 'added_by' in entry ? entry.added_by : undefined
					}
				]
	);

export const toMine = (entries: RecipeEntry[] | null | undefined): Map<number, Mine> =>
	new Map(
		(entries ?? []).flatMap((entry) =>
			entry.recipe?.Id === undefined
				? []
				: [
						[
							entry.recipe.Id,
							{
								created: entry.created === true,
								liked: entry.relationship != null,
								rating: entry.relationship?.Props?.rating ?? null
							}
						] as const
					]
		)
	);

/** Every category once, however it was typed, in alphabetical order. */
export function categoriesOf(recipes: LibraryRecipe[]): string[] {
	const found = new Map<string, string>();
	for (const { props } of recipes) {
		const key = plain(props.category);
		if (key && !found.has(key)) found.set(key, props.category!.trim());
	}
	return [...found.values()].sort((a, b) => a.localeCompare(b));
}

export function filterRecipes(
	recipes: LibraryRecipe[],
	mine: ReadonlyMap<number, Mine>,
	{ view, query, category, sort }: RecipeFilter
): LibraryRecipe[] {
	const words = plain(query).split(/\s+/).filter(Boolean);
	const name = (recipe: LibraryRecipe) => recipe.props.name ?? '';
	const rating = (recipe: LibraryRecipe) => mine.get(recipe.id)?.rating ?? 0;

	return recipes
		.filter(({ id }) =>
			view === 'mine' ? mine.get(id)?.created : view === 'liked' ? mine.get(id)?.liked : true
		)
		.filter(({ props }) => !category || plain(props.category) === plain(category))
		.filter(({ props }) => {
			if (words.length === 0) return true;
			const text = plain(
				[
					props.name,
					props.origin,
					props.category,
					props.description,
					...(props.ingredients ?? [])
				].join(' ')
			);
			return words.every((word) => text.includes(word));
		})
		.sort((a, b) =>
			sort === 'name'
				? name(a).localeCompare(name(b))
				: // Ids are never handed out twice, so a higher one is a newer recipe.
					(sort === 'rating' ? rating(b) - rating(a) : 0) || b.id - a.id
		);
}

/** The items of a pasted list, without its bullets. Leading amounts, such as "2 eggs", stay. */
export const splitList = (text: string): string[] =>
	text
		.split(/\r?\n/)
		.map((line) => line.replace(/^\s*(?:[-*•–]\s+|\d+[.)]\s+)/, '').trim())
		.filter(Boolean);

/** Puts pasted items in place of an empty row, or after one that has text. */
export const insertItems = (list: string[], index: number, items: string[]): string[] => [
	...list.slice(0, index),
	...(list[index]?.trim() ? [list[index]] : []),
	...items,
	...list.slice(index + 1)
];

export function moveItem(list: string[], from: number, to: number): string[] {
	if (to < 0 || to >= list.length) return list;
	const moved = [...list];
	moved.splice(to, 0, ...moved.splice(from, 1));
	return moved;
}
