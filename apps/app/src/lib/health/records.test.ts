import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteAllRecords, RecordList } from './records.svelte';

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const two = {
	records: [
		{ id: 'a', version: 1 },
		{ id: 'b', version: 2 }
	],
	can_edit: true
};

afterEach(() => vi.unstubAllGlobals());

describe('record list', () => {
	it.each([403, 404, 500])('is emptied when loading again fails with %i', async (status) => {
		const fetch = vi.fn().mockResolvedValueOnce(answer(two));
		vi.stubGlobal('fetch', fetch);
		const list = new RecordList(3);
		await list.load();
		expect(list.records).toHaveLength(2);
		expect(list.canEdit).toBe(true);

		fetch.mockResolvedValueOnce(answer({}, status));
		await list.load();
		expect(list.records).toEqual([]);
		expect(list.canEdit).toBe(false);
		expect(list.failure).toBe(status);
	});
});

describe('deleting all records', () => {
	const run = (...answers: Response[]) => {
		const fetch = vi.fn();
		answers.forEach((response) => fetch.mockResolvedValueOnce(response));
		vi.stubGlobal('fetch', fetch);
		return { done: deleteAllRecords(3), fetch };
	};

	it('deletes each with its version', async () => {
		const { done, fetch } = run(answer(two), answer({}), answer({}));
		expect(await done).toBe(true);
		expect(fetch.mock.calls.slice(1).map((c) => c[0])).toEqual([
			'/api/health-record/a?version=1',
			'/api/health-record/b?version=2'
		]);
	});

	it('says when only some could be deleted', async () => {
		const { done, fetch } = run(answer(two), answer({}), answer({}, 409));
		expect(await done).toBe(false);
		expect(fetch).toHaveBeenCalledTimes(3);
	});

	it('deletes nothing when they cannot be listed', async () => {
		const { done, fetch } = run(answer({}, 500));
		expect(await done).toBe(false);
		expect(fetch).toHaveBeenCalledTimes(1);
	});
});
