import type { SubmitFunction } from '@sveltejs/kit';

/**
 * For use:enhance on forms that may lead to the consent page of MCP clients. That page only works
 * when the browser itself loads it.
 */
export const fullPageRedirect: SubmitFunction =
	() =>
	async ({ result, update }) => {
		if (result.type === 'redirect') location.assign(result.location);
		else await update();
	};
