import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMediaSession } from './mediaSession';

const a = '/api/media/people/3/a.png';
const b = '/api/media/people/3/b.png';
const c = '/api/media/people/3/c.png';

let fetchMock: ReturnType<typeof vi.fn>;
const deleted = () =>
	fetchMock.mock.calls.map(([url]) => decodeURIComponent(String(url).split('key=')[1]));

describe('createMediaSession', () => {
	beforeEach(() => {
		fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('discard deletes uploads but not removed (still stored) media', async () => {
		const session = createMediaSession({ type: 'person', id: 3 });
		session.trackUpload(a);
		session.markRemoved(b);

		await session.discard();

		expect(deleted()).toEqual(['people/3/a.png']);
		fetchMock.mockClear();
		await session.discard();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('commit keeps referenced uploads and deletes unreferenced and removed ones', async () => {
		const session = createMediaSession({ type: 'person', id: 3 });
		session.trackUpload(a);
		session.trackUpload(c);
		session.markRemoved(b);

		await session.commit([a, undefined]);

		expect(deleted().sort()).toEqual(['people/3/b.png', 'people/3/c.png']);
	});

	it('resets after commit', async () => {
		const session = createMediaSession({ type: 'person', id: 3 });
		session.trackUpload(a);
		await session.commit([a]);
		await session.discard();

		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('resolves a lazy target and does nothing when it is missing', async () => {
		const session = createMediaSession(() => undefined);
		session.trackUpload(a);

		await session.discard();

		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('targets the recipe endpoint for recipe sessions', async () => {
		const session = createMediaSession({ type: 'recipe', id: 2 });
		session.trackUpload('/api/media/recipes/2/x.png');

		await session.discard();

		expect(fetchMock.mock.calls[0][0]).toContain('/api/recipe/2/media?key=');
	});

	it('dispose aborts the signal, discards uploads and deletes late uploads', async () => {
		const session = createMediaSession({ type: 'person', id: 3 });
		session.trackUpload(a);
		expect(session.signal.aborted).toBe(false);

		await session.dispose();

		expect(session.signal.aborted).toBe(true);
		expect(deleted()).toEqual(['people/3/a.png']);

		fetchMock.mockClear();
		session.trackUpload(c);
		await vi.waitFor(() => expect(deleted()).toEqual(['people/3/c.png']));
	});

	it('discard alone keeps the session usable', async () => {
		const session = createMediaSession({ type: 'person', id: 3 });
		await session.discard();
		session.trackUpload(a);
		await session.discard();

		expect(session.signal.aborted).toBe(false);
		expect(deleted()).toEqual(['people/3/a.png']);
	});
});
