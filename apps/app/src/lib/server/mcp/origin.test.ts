import type { RequestEvent } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { originHandle } from './origin';

const APP = 'https://app.example';

async function send(path: string, method: string, type?: string, origin?: string) {
	const headers = new Headers();
	if (type) headers.set('Content-Type', type);
	if (origin) headers.set('Origin', origin);
	const request = new Request(APP + path, { method, headers });
	const resolve = vi.fn(async () => new Response('reached'));
	const event = { request, url: new URL(request.url) } as unknown as RequestEvent;
	return (await originHandle({ event, resolve })).status;
}

const FORM = 'application/x-www-form-urlencoded';

describe('originHandle', () => {
	it.each([FORM, 'multipart/form-data; boundary=x', 'text/plain', 'Text/Plain;charset=utf-8'])(
		'refuses a %s form of another site',
		async (type) => {
			expect(await send('/logout', 'POST', type, 'https://evil.example')).toBe(403);
			expect(await send('/logout', 'POST', type)).toBe(403);
		}
	);

	it.each(['PUT', 'PATCH', 'DELETE'])('refuses it for %s too', async (method) => {
		expect(await send('/api/account', method, FORM, 'https://evil.example')).toBe(403);
	});

	it('accepts forms of the app, json and reading', async () => {
		expect(await send('/accept-privacy', 'POST', FORM, APP)).toBe(200);
		expect(await send('/api/person', 'POST', 'application/json')).toBe(200);
		expect(await send('/', 'GET')).toBe(200);
	});

	it('makes an exception only for the token endpoint', async () => {
		expect(await send('/oauth/token', 'POST', FORM)).toBe(200);
		expect(await send('/oauth/token/', 'POST', FORM)).toBe(403);
		expect(await send('/authorize', 'POST', FORM)).toBe(403);
	});
});
