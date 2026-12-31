import type { KVNamespace } from '@cloudflare/workers-types';
import { describe, expect, it, vi } from 'vitest';
import { forgetGoogleId, rememberedGoogleId, rememberGoogleId } from './registration';
import { validateSessionToken } from './session';
import { makeCookies } from './test-event';

function makeStore() {
	const values = new Map<string, string>();
	const store = {
		get: async (key: string) => values.get(key) ?? null,
		put: vi.fn(async (key: string, value: string) => void values.set(key, value)),
		delete: async (key: string) => void values.delete(key)
	};
	return { values, put: store.put, kv: store as unknown as KVNamespace };
}

describe('an unfinished registration', () => {
	it('is known to the same browser only, until it is finished', async () => {
		const { kv, values } = makeStore();
		const browser = { cookies: makeCookies() as never };
		await rememberGoogleId(browser, 'google-1', kv);

		expect(await rememberedGoogleId(browser, kv)).toBe('google-1');
		expect(await rememberedGoogleId({ cookies: makeCookies() as never }, kv)).toBeNull();
		const guess = makeCookies({ registration: 'google-1' }) as never;
		expect(await rememberedGoogleId({ cookies: guess }, kv)).toBeNull();

		await forgetGoogleId(browser, kv);
		expect(await rememberedGoogleId(browser, kv)).toBeNull();
		expect(values.size).toBe(0);
	});

	it('does not tell the browser the id, and ends on its own', async () => {
		const { kv, put } = makeStore();
		const cookies = makeCookies();
		await rememberGoogleId({ cookies: cookies as never }, 'google-1', kv);
		expect(JSON.stringify([...cookies.jar])).not.toContain('google-1');
		expect(cookies.set.mock.calls[0][2]).toMatchObject({ httpOnly: true, maxAge: 1800 });
		expect(put.mock.calls[0].at(2)).toEqual({ expirationTtl: 1800 });
	});

	it('is not a login', async () => {
		const get = vi.fn(async () => ({}));
		const kv = { get } as unknown as KVNamespace;
		expect(await validateSessionToken('registration:abc', kv)).toBeNull();
		expect(get).not.toHaveBeenCalled();
	});
});
