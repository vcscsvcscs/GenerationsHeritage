import type { KVNamespace } from '@cloudflare/workers-types';
import type { RequestEvent } from '@sveltejs/kit';
import { encodeHexLowerCase } from '@oslojs/encoding';

const COOKIE = 'registration';
// The form may be on an address with a language prefix.
const COOKIE_PATH = '/';
/** Time to fill in the form, in seconds. */
const MAX_AGE = 60 * 30;

const keyOf = (token: string) => `registration:${token}`;

/**
 * Keeps who logged in with Google until the registration form is sent. The form itself cannot be
 * trusted with that, as anyone could send the Google id of someone else.
 */
export async function rememberGoogleId(
	{ cookies }: Pick<RequestEvent, 'cookies'>,
	googleId: string,
	store: KVNamespace
): Promise<void> {
	const token = encodeHexLowerCase(crypto.getRandomValues(new Uint8Array(32)));
	await store.put(keyOf(token), googleId, { expirationTtl: MAX_AGE });
	cookies.set(COOKIE, token, {
		httpOnly: true,
		path: COOKIE_PATH,
		secure: import.meta.env.PROD,
		sameSite: 'lax',
		maxAge: MAX_AGE
	});
}

/** The Google id of whoever is registering, or null if they have to log in with Google again. */
export async function rememberedGoogleId(
	{ cookies }: Pick<RequestEvent, 'cookies'>,
	store: KVNamespace
): Promise<string | null> {
	const token = cookies.get(COOKIE);
	return token ? store.get(keyOf(token)) : null;
}

export async function forgetGoogleId(
	{ cookies }: Pick<RequestEvent, 'cookies'>,
	store: KVNamespace
): Promise<void> {
	const token = cookies.get(COOKIE);
	cookies.delete(COOKIE, { path: COOKIE_PATH });
	if (token) await store.delete(keyOf(token));
}
