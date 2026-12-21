import { describe, expect, it } from 'vitest';
import { toResponse } from './proxy';

describe('toResponse', () => {
	it('serializes data on success', async () => {
		const r = toResponse({ response: { ok: true, status: 201 }, data: { a: 1 } });
		expect(r.status).toBe(201);
		expect(await r.json()).toEqual({ a: 1 });
	});

	it('returns an empty body when there is no data', async () => {
		const r = toResponse({ response: { ok: true, status: 200 } });
		expect(r.status).toBe(200);
		expect(await r.text()).toBe('');
	});

	it('passes the error through with its status', async () => {
		const r = toResponse({ response: { ok: false, status: 403 }, error: { msg: 'no' } });
		expect(r.status).toBe(403);
		expect(await r.json()).toEqual({ msg: 'no' });
	});
});
