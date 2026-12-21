import type { components } from '$lib/api/api.gen';
import { savePatch } from '$lib/api/savePatch';

export type RecipeProps = components['schemas']['RecipeProperties'];
export type LikesProps = components['schemas']['LikesProperties'];

export type RecipeEntry = {
	id: number;
	props: RecipeProps;
	/** The person is the creator of the recipe. */
	created: boolean;
	/** The person's Likes relationship properties, when there is one. */
	likes: LikesProps | null;
};

/** Combines the recipes and Created/Likes relationships returned for one person into list entries. */
export function buildRecipeEntries(
	recipes: components['schemas']['Recipe'][] | undefined,
	relations: components['schemas']['Likes'][] | undefined,
	personId: number
): RecipeEntry[] {
	const entries: RecipeEntry[] = [];
	for (const recipe of recipes ?? []) {
		if (recipe.Id === undefined) continue;
		const own = (relations ?? []).filter(
			(r) => r.EndId === recipe.Id && (r.StartId === undefined || r.StartId === personId)
		);
		entries.push({
			id: recipe.Id,
			props: recipe.Props ?? {},
			created: own.some((r) => r.Type === 'Created'),
			likes: own.find((r) => r.Type === 'Likes')?.Props ?? null
		});
	}
	return entries;
}

export function isFavourite(entry: RecipeEntry): boolean {
	return entry.likes?.favourite === true;
}

/** Splits entries into the recipes the person created and the ones they only like. */
export function groupRecipeEntries(entries: RecipeEntry[]): {
	created: RecipeEntry[];
	liked: RecipeEntry[];
} {
	return {
		created: entries.filter((e) => e.created),
		liked: entries.filter((e) => !e.created && e.likes !== null)
	};
}

export async function fetchPersonRecipes(personId: number): Promise<RecipeEntry[] | null> {
	try {
		const response = await fetch(`/api/person/${personId}/recipes`);
		if (!response.ok) return null;
		const body = (await response.json()) as {
			recipes?: components['schemas']['Recipe'][];
			recipeRelations?: components['schemas']['Likes'][];
		};
		return buildRecipeEntries(body.recipes, body.recipeRelations, personId);
	} catch (e) {
		console.error('Error fetching recipes', e);
		return null;
	}
}

export async function fetchRecipe(recipeId: number): Promise<RecipeProps | null> {
	try {
		const response = await fetch(`/api/recipe/${recipeId}`);
		if (!response.ok) return null;
		return ((await response.json()) as components['schemas']['Recipe']).Props ?? {};
	} catch (e) {
		console.error('Error fetching recipe', e);
		return null;
	}
}

/** Creates a recipe for the person. Returns the new recipe id, or null on failure. */
export async function createRecipe(personId: number, props: RecipeProps): Promise<number | null> {
	try {
		const response = await fetch(`/api/person/${personId}/recipes`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(props)
		});
		if (!response.ok) return null;
		return ((await response.json()) as components['schemas']['Recipe']).Id ?? null;
	} catch (e) {
		console.error('Error creating recipe', e);
		return null;
	}
}

export const saveRecipe = (recipeId: number, draft: RecipeProps) =>
	savePatch(`/api/recipe/${recipeId}`, draft, 'recipe');

export async function deleteRecipe(recipeId: number): Promise<boolean> {
	try {
		return (await fetch(`/api/recipe/${recipeId}`, { method: 'DELETE' })).ok;
	} catch (e) {
		console.error('Error deleting recipe', e);
		return false;
	}
}

/** Sets the person's Likes flags on a recipe. */
export async function setLikes(
	recipeId: number,
	personId: number,
	likes: LikesProps
): Promise<boolean> {
	try {
		const response = await fetch(`/api/recipe/${recipeId}/relationship`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ id: personId, relationship: likes })
		});
		return response.ok;
	} catch (e) {
		console.error('Error updating recipe likes', e);
		return false;
	}
}

export async function removeLikes(recipeId: number, personId: number): Promise<boolean> {
	try {
		const response = await fetch(`/api/recipe/${recipeId}/relationship?personId=${personId}`, {
			method: 'DELETE'
		});
		return response.ok;
	} catch (e) {
		console.error('Error removing recipe likes', e);
		return false;
	}
}

/** All photo urls a recipe currently references. */
export function recipeMediaUrls(props: RecipeProps): string[] {
	return (props.photos ?? []).flatMap((p) => (p.url ? [p.url] : []));
}

/** Returns the list without blank entries, trimmed. */
export function cleanList(items: string[]): string[] {
	return items.map((i) => i.trim()).filter((i) => i !== '');
}
