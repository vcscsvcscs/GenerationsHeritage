import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiResult } from '$lib/api/call';
import type { ConditionTerm } from './api';
import { createTermSearch, type TermSearchState } from './termSearch';

type Answer = ApiResult<{ terms: ConditionTerm[] }>;

const term = (id: string): ConditionTerm => ({ id, category: 'condition', names: [] });
const found = (id: string): Answer => ({ ok: true, data: { terms: [term(id)] } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
	const pending: ((answer: Answer) => void)[] = [];
	const search = vi.fn((_query: string) => new Promise<Answer>((done) => pending.push(done)));
	const states: TermSearchState[] = [];
	const combo = createTermSearch(search, (state) => states.push(state), 300);
	return { search, pending, states, combo, last: () => states.at(-1)! };
}

describe('term search', () => {
	it('waits until typing pauses', async () => {
		const { search, combo } = setup();
		combo.query('as');
		await vi.advanceTimersByTimeAsync(200);
		combo.query('ast ');
		await vi.advanceTimersByTimeAsync(300);
		expect(search.mock.calls).toEqual([['ast']]);
	});

	it('does not search for less than two characters', async () => {
		const { search, combo, last } = setup();
		combo.query(' a ');
		await vi.advanceTimersByTimeAsync(300);
		expect(search).not.toHaveBeenCalled();
		expect(last().status).toBe('short');
	});

	it('drops answers that come after the text changed', async () => {
		const { pending, combo, last } = setup();
		combo.query('as');
		await vi.advanceTimersByTimeAsync(300);
		combo.query('di');
		await vi.advanceTimersByTimeAsync(300);
		pending[1](found('diabetes'));
		pending[0](found('asthma'));
		await vi.advanceTimersByTimeAsync(0);
		expect(last().terms).toEqual([term('diabetes')]);
	});

	it('drops the answer once cleared or cancelled', async () => {
		const { pending, combo, states, last } = setup();
		combo.query('as');
		await vi.advanceTimersByTimeAsync(300);
		combo.query('');
		pending[0](found('asthma'));
		await vi.advanceTimersByTimeAsync(0);
		expect(last().status).toBe('short');

		combo.query('di');
		combo.cancel();
		const count = states.length;
		await vi.advanceTimersByTimeAsync(300);
		expect(states).toHaveLength(count);
	});

	it('says when searching failed', async () => {
		const { pending, combo, last } = setup();
		combo.query('as');
		await vi.advanceTimersByTimeAsync(300);
		pending[0]({ ok: false, status: 500 });
		await vi.advanceTimersByTimeAsync(0);
		expect(last().status).toBe('failed');
	});
});
