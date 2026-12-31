import { describe, expect, it } from 'vitest';
import { rememberConsentPage, takeReturnTarget } from './returnTo';
import { makeCookies } from './test-event';

function remember(address: string) {
	const cookies = makeCookies();
	rememberConsentPage({ url: new URL(address), cookies } as never);
	return cookies;
}

describe('returning to the consent page', () => {
	it('keeps the whole address, and only once', () => {
		const cookies = remember('https://app.example/authorize?client_id=a%3Ab&state=x%20y');
		expect(cookies.set.mock.calls[0][2]).toMatchObject({ httpOnly: true, sameSite: 'lax' });
		expect(takeReturnTarget(cookies as never)).toBe('/authorize?client_id=a%3Ab&state=x%20y');
		expect(takeReturnTarget(cookies as never)).toBeNull();
	});

	it.each(['/', '/map?a=1', '/authorize', '/authorize/more?a=1', '//evil.example/authorize?a=1'])(
		'does not remember %s',
		(path) => {
			expect(remember(`https://app.example${path}`).jar.size).toBe(0);
		}
	);

	it('does not remember what a browser would drop', () => {
		expect(remember(`https://app.example/authorize?state=${'a'.repeat(5000)}`).jar.size).toBe(0);
	});

	it.each([
		'https://evil.example/authorize?a=1',
		'//evil.example',
		'/\\evil.example',
		'/authorize.evil.example?',
		'/logout',
		''
	])('ignores and forgets a changed cookie: %s', (target) => {
		const cookies = makeCookies({ return_to: target });
		expect(takeReturnTarget(cookies as never)).toBeNull();
		expect(cookies.jar.size).toBe(0);
	});
});
