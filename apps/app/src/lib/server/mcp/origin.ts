import type { Handle } from '@sveltejs/kit';
import { TOKEN_PATH } from './paths';

const FORM_TYPES = new Set([
	'application/x-www-form-urlencoded',
	'multipart/form-data',
	'text/plain'
]);
const CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Whether a form was sent from another site. This is the check SvelteKit does with checkOrigin. */
export function isForeignForm(request: Request, origin: string): boolean {
	const type = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() ?? '';
	return (
		CHANGING.has(request.method) && FORM_TYPES.has(type) && request.headers.get('origin') !== origin
	);
}

/**
 * Replaces checkOrigin of SvelteKit, which allows no exceptions. MCP clients send a form without an
 * origin to the token endpoint. That is safe there, as it takes no cookie.
 */
export const originHandle: Handle = ({ event, resolve }) => {
	if (event.url.pathname !== TOKEN_PATH && isForeignForm(event.request, event.url.origin)) {
		return new Response(`Cross-site ${event.request.method} form submissions are forbidden`, {
			status: 403
		});
	}
	return resolve(event);
};
