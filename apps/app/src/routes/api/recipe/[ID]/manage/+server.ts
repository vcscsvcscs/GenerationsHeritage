import { redirect } from '@sveltejs/kit';
import { requireManageRecipe } from '$lib/server/recipeAccess';
import type { RequestEvent } from './$types';

/** 204 when the session user can manage the recipe, otherwise the mapped error status. */
export async function GET(event: RequestEvent): Promise<Response> {
	if (event.locals.session === null) {
		return redirect(302, '/login');
	}

	const denied = await requireManageRecipe(Number(event.params.ID), event.locals.session.userId);
	return denied ?? new Response(null, { status: 204 });
}
