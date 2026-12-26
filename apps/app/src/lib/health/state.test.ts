import { afterEach, describe, expect, it, vi } from 'vitest';
import { HealthState } from './state.svelte';

const respond = (body: unknown, status = 200) => {
	const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
	vi.stubGlobal('fetch', fetch);
	return fetch;
};
const sent = (fetch: ReturnType<typeof respond>) => JSON.parse(fetch.mock.calls[0][1].body);

afterEach(() => vi.unstubAllGlobals());

describe('health consent', () => {
	it('is given and withdrawn through the settings', async () => {
		const state = new HealthState();
		state.load({});
		expect(state.consentAt).toBeUndefined();

		let fetch = respond({ health_consent_at: 100 });
		expect(await state.consent(true)).toBe(true);
		expect(sent(fetch)).toEqual({ health_consent: true });
		expect(state.consentAt).toBe(100);

		fetch = respond({});
		await state.consent(false);
		expect(sent(fetch)).toEqual({ health_consent: false });
		expect(state.consentAt).toBeUndefined();
	});

	it('stays as it was if saving fails', async () => {
		const state = new HealthState();
		state.load({ health_consent_at: 100 });
		respond({ msg: 'down' }, 500);
		expect(await state.consent(false)).toBe(false);
		expect(state.consentAt).toBe(100);
	});

	const refusal = { ok: false as const, status: 403, body: { code: 'consent_required' } };

	it('is asked again, with an unticked box, when it was withdrawn elsewhere', async () => {
		const state = new HealthState();
		state.load({});
		state.accepted = true;
		respond({ health_consent_at: 100 });
		await state.consent(true);
		expect(state.accepted).toBe(false);

		expect(state.refused({ ok: false, status: 403, body: { msg: 'not allowed' } })).toBe(false);
		expect(state.consentAt).toBe(100);
		expect(state.askedAgain).toBe(false);

		state.accepted = true;
		expect(state.refused(refusal)).toBe(true);
		expect([state.consentAt, state.accepted, state.askedAgain]).toEqual([undefined, false, true]);

		state.startAsking();
		expect(state.askedAgain).toBe(false);
	});

	it('notices a withdrawal when the settings are read again', async () => {
		const state = new HealthState();
		state.load({ health_consent_at: 100 });
		state.accepted = true;
		respond({});
		expect(await state.refresh()).toBe(true);
		expect([state.consentAt, state.accepted, state.askedAgain]).toEqual([undefined, false, true]);
	});

	it('does not read a failed request as no consent', async () => {
		const state = new HealthState();
		state.load(undefined);
		respond({}, 500);
		expect(await state.refresh()).toBe(false);
		expect(state.known).toBe(false);

		state.load({ health_consent_at: 100 });
		expect(await state.refresh()).toBe(false);
		expect(state.consentAt).toBe(100);
	});

	it('keeps asking for the review until it is finished', async () => {
		const state = new HealthState();
		state.load({ health_review: true });
		respond({ msg: 'down' }, 500);
		expect(await state.finishReview()).toBe(false);
		expect(state.review).toBe(true);

		const fetch = respond({});
		expect(await state.finishReview()).toBe(true);
		expect(sent(fetch)).toEqual({ health_review: false });
		expect(state.review).toBe(false);
	});
});
