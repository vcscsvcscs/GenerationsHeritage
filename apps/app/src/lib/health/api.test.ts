import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	addName,
	conflictOf,
	deleteRecord,
	existingTerm,
	isConsentError,
	searchTerms,
	updateRecord
} from './api';

const respond = (body: unknown, status = 200) => {
	const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
	vi.stubGlobal('fetch', fetch);
	return fetch;
};

afterEach(() => vi.unstubAllGlobals());

describe('health api', () => {
	it('searches with a POST, so that the text is in no address', async () => {
		const fetch = respond({ terms: [] });
		await searchTerms('asthma');
		const [url, init] = fetch.mock.calls[0];
		expect(url).toBe('/api/condition-terms/search');
		expect(init.method).toBe('POST');
		expect(JSON.parse(init.body)).toEqual({ q: 'asthma' });
	});

	it('sends the version with changes and deletions', async () => {
		let fetch = respond({});
		await updateRecord('r', 3, { note: null });
		expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
			version: 3,
			changes: { note: null }
		});
		fetch = respond({});
		await deleteRecord('r', 3);
		expect(fetch.mock.calls[0][0]).toBe('/api/health-record/r?version=3');
	});

	it('finds the current record of a conflict', async () => {
		respond({ msg: 'changed', current: { version: 4 } }, 409);
		expect(conflictOf(await updateRecord('r', 3, {}))).toEqual({ version: 4 });
		respond({ msg: 'x' }, 400);
		expect(conflictOf(await updateRecord('r', 3, {}))).toBeUndefined();
	});

	it('finds the term that has a name already', async () => {
		respond({ msg: 'exists', term: { id: 't' } }, 409);
		expect(existingTerm(await addName('u', { name: 'x', language: 'en' }))).toEqual({ id: 't' });
	});

	it('tells missing consent from other refusals by the code', async () => {
		respond({ msg: 'x', code: 'consent_required' }, 403);
		expect(isConsentError(await updateRecord('r', 1, {}))).toBe(true);
		respond({ msg: 'consent to storing health data is required' }, 403);
		expect(isConsentError(await updateRecord('r', 1, {}))).toBe(false);
	});
});
