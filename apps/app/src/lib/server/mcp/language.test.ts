import { beforeEach, describe, expect, it, vi } from 'vitest';
import { languageTag } from '$lib/paraglide/runtime';
import { makeCookies } from '$lib/server/test-event';

const { GET } = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock('$lib/api/client', () => ({ client: { GET } }));

import { languageHandle } from '$lib/server/language';
import { consentLanguageHandle } from './language';

const ON = { MCP_ENABLED: 'true', APP_ORIGIN: 'https://app.example', OAUTH_KV: {} };

async function open({
	userId = 7 as number | null,
	last = '',
	route = '/authorize',
	env = ON
} = {}) {
	const url = new URL(`https://app.example${route}?client_id=a`);
	const event = {
		url,
		request: new Request(url),
		route: { id: route },
		locals: { session: userId === null ? null : { userId } },
		cookies: makeCookies(last ? { paraglide_lang: last } : {}),
		platform: { env }
	};
	const seen = { language: '', html: '' };
	await consentLanguageHandle({
		event: event as never,
		resolve: async (passed, options) => {
			expect(passed).toBe(event);
			seen.language = languageTag();
			const html = '<html lang="%paraglide.lang%">';
			seen.html = String((await options?.transformPageChunk?.({ html, done: true })) ?? '');
			return new Response();
		}
	});
	return seen;
}

describe('the language of the consent page', () => {
	beforeEach(() => {
		GET.mockReset().mockResolvedValue({ data: {} });
	});

	// Has to be the first test: what it is about happens when the first consent page is opened.
	it('does not change the language of later pages', async () => {
		const english = async () => {
			const url = new URL('https://app.example/en/login');
			let language = '';
			await languageHandle({
				event: { url, request: new Request(url), locals: {}, cookies: makeCookies() } as never,
				resolve: async () => {
					language = languageTag();
					return new Response();
				}
			});
			return language;
		};
		expect(await english()).toBe('en');
		await open({ last: 'hu' });
		expect(await english()).toBe('en');
	});

	it('is the one saved on the account', async () => {
		GET.mockResolvedValue({ data: { language: 'en' } });
		expect(await open({ last: 'hu' })).toEqual({ language: 'en', html: '<html lang="en">' });
		GET.mockResolvedValue({ data: { language: 'hu' } });
		expect(await open({ last: 'en' })).toEqual({ language: 'hu', html: '<html lang="hu">' });
	});

	it('is else the one of the last page', async () => {
		expect((await open({ last: 'en' })).language).toBe('en');
		expect((await open({ last: 'en', userId: null })).language).toBe('en');
		expect((await open({ last: 'xx' })).language).toBe('hu');
		expect((await open({ userId: null })).language).toBe('hu');
	});

	it('does not need the db-adapter', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		GET.mockRejectedValue(new Error('unreachable'));
		expect((await open({ last: 'en' })).language).toBe('en');
	});

	it('leaves other pages alone', async () => {
		expect((await open({ route: '/login' })).html).toBe('');
		expect((await open({ env: {} as typeof ON })).html).toBe('');
		expect(GET).not.toHaveBeenCalled();
	});
});
