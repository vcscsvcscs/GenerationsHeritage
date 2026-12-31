import type { RequestEvent } from '@sveltejs/kit';

const COOKIE = 'return_to';
/** Long enough to register in between. */
const MAX_AGE = 60 * 30;
/** Browsers drop larger cookies. */
const MAX_LENGTH = 3800;

/** Only the consent page of MCP clients, so that no link can send people anywhere else. */
const isConsentPage = (target: string) => target.startsWith('/authorize?');

/** Remembers the consent page, for coming back after logging in or accepting the privacy notice. */
export function rememberConsentPage({ url, cookies }: Pick<RequestEvent, 'url' | 'cookies'>): void {
	const target = url.pathname + url.search;
	if (!isConsentPage(target) || encodeURIComponent(target).length > MAX_LENGTH) return;
	cookies.set(COOKIE, target, {
		httpOnly: true,
		maxAge: MAX_AGE,
		secure: import.meta.env.PROD,
		path: '/',
		sameSite: 'lax'
	});
}

/** Where to go instead of the start page, if anywhere. Forgets it, so that it is used only once. */
export function takeReturnTarget(cookies: RequestEvent['cookies']): string | null {
	const target = cookies.get(COOKIE);
	if (target === undefined) return null;
	cookies.delete(COOKIE, { path: '/' });
	return isConsentPage(target) ? target : null;
}
