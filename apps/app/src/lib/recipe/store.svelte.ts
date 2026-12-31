import type { ApiResult } from '$lib/api/call';
import { getCookbook, getPersonRecipes, likeRecipe, rateRecipe, unlikeRecipe } from './api';
import {
	categoriesOf,
	emptyFilter,
	toLibrary,
	toMine,
	type LibraryRecipe,
	type Mine
} from './library';

/** How far relatives may be for their recipes to be in the family cookbook. */
const DISTANCE = 5;

/** The family cookbook. Kept while the app is open, so that the list is there at once when returning. */
export class RecipeStore {
	recipes: LibraryRecipe[] = $state.raw([]);
	mine: ReadonlyMap<number, Mine> = $state.raw(new Map());
	/** False until the first answer. */
	loaded = $state(false);
	/** The http status of the last failure. */
	failure: number | null = $state(null);
	/** Left as it was when the user returns from a recipe. */
	filter = $state(emptyFilter());
	/** The recipe that was saved without some of its photos. */
	photosFailed: number | undefined = $state();

	readonly categories = $derived(categoriesOf(this.recipes));

	async load(): Promise<void> {
		const [cookbook, own] = await Promise.all([getCookbook(DISTANCE), getPersonRecipes('me')]);
		if (cookbook.ok) this.recipes = toLibrary(cookbook.data.entries);
		if (own.ok) this.mine = toMine(own.data.entries);
		this.failure = !cookbook.ok ? cookbook.status : !own.ok ? own.status : null;
		this.loaded = true;
	}

	find(id: number): LibraryRecipe | undefined {
		return this.recipes.find((recipe) => recipe.id === id);
	}

	isLiked(id: number): boolean {
		return this.mine.get(id)?.liked === true;
	}

	/** The answer tells if the recipe is gone, because nobody else was connected to it. */
	async toggleLike(id: number): Promise<ApiResult<{ deleted_recipe?: number } | undefined>> {
		if (!this.isLiked(id)) {
			const result = await likeRecipe(id);
			if (!result.ok) return result;
			this.change(id, { liked: true });
			return { ok: true, data: undefined };
		}
		const result = await unlikeRecipe(id);
		if (!result.ok) return result;
		this.change(id, { liked: false, rating: null });
		if (result.data?.deleted_recipe !== undefined) {
			this.recipes = this.recipes.filter((recipe) => recipe.id !== id);
		}
		return result;
	}

	async rate(id: number, rating: number): Promise<ApiResult<unknown>> {
		const result = await rateRecipe(id, rating);
		if (result.ok) this.change(id, { liked: true, rating });
		return result;
	}

	private change(id: number, changes: Partial<Mine>): void {
		const before = this.mine.get(id) ?? { created: false, liked: false, rating: null };
		this.mine = new Map(this.mine).set(id, { ...before, ...changes });
	}
}
