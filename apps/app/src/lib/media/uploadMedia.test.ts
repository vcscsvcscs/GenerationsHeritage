import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteMedia, deleteUnreferencedMedia, personMediaUrls, uploadMedia } from './uploadMedia';

const person3 = { type: 'person', id: 3 } as const;

const file = new File(['data'], 'me.png', { type: 'image/png' });

function mockFetch(response: Response | Error) {
	const fetchMock =
		response instanceof Error
			? vi.fn().mockRejectedValue(response)
			: vi.fn().mockResolvedValue(response);
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}

describe('uploadMedia', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('posts the file as multipart form data and returns the url', async () => {
		const fetchMock = mockFetch(Response.json({ url: '/api/media/people/3/x.png' }));

		await expect(uploadMedia(person3, file)).resolves.toBe('/api/media/people/3/x.png');

		const [path, init] = fetchMock.mock.calls[0];
		expect(path).toBe('/api/person/3/media');
		expect(init.method).toBe('POST');
		expect((init.body as FormData).get('file')).toBeInstanceOf(File);
	});

	it.each([413, 415, 500])('rejects with a message for status %i', async (status) => {
		mockFetch(new Response(null, { status }));

		await expect(uploadMedia(person3, file)).rejects.toThrow(/.+/);
	});

	it('uses distinct messages for too large and unsupported files', async () => {
		const messages: string[] = [];
		for (const status of [413, 415, 500]) {
			mockFetch(new Response(null, { status }));
			messages.push(await uploadMedia(person3, file).catch((e: Error) => e.message));
		}

		expect(new Set(messages).size).toBe(3);
	});

	it('rejects with the upload failed message on network errors', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockFetch(new TypeError('Failed to fetch'));

		await expect(uploadMedia(person3, file)).rejects.toThrow(/.+/);
	});

	it('adds the kind hint to the upload url', async () => {
		const fetchMock = mockFetch(Response.json({ url: '/api/media/people/3/x.png' }));

		await uploadMedia(person3, file, 'profile_picture');

		expect(fetchMock.mock.calls[0][0]).toBe('/api/person/3/media?kind=profile_picture');
	});
});

describe('deleteMedia', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('deletes by key extracted from the media url', async () => {
		const fetchMock = mockFetch(new Response(null, { status: 204 }));

		await deleteMedia(person3, '/api/media/people/3/abc.png');

		expect(fetchMock).toHaveBeenCalledWith('/api/person/3/media?key=people%2F3%2Fabc.png', {
			method: 'DELETE'
		});
	});

	it('ignores urls that are not stored media', async () => {
		const fetchMock = mockFetch(new Response(null, { status: 204 }));

		await deleteMedia(person3, 'https://example.com/a.png');

		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('never throws on failures', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockFetch(new TypeError('Failed to fetch'));
		await expect(deleteMedia(person3, '/api/media/people/3/abc.png')).resolves.toBeUndefined();

		mockFetch(new Response(null, { status: 500 }));
		await expect(deleteMedia(person3, '/api/media/people/3/abc.png')).resolves.toBeUndefined();
	});
});

describe('recipe targets', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('uploads and deletes through the recipe endpoint', async () => {
		const fetchMock = mockFetch(Response.json({ url: '/api/media/recipes/9/x.png' }));
		const recipe = { type: 'recipe', id: '9' } as const;

		await uploadMedia(recipe, file);
		await deleteMedia(recipe, '/api/media/recipes/9/x.png');

		expect(fetchMock.mock.calls[0][0]).toBe('/api/recipe/9/media');
		expect(fetchMock.mock.calls[1][0]).toBe('/api/recipe/9/media?key=recipes%2F9%2Fx.png');
	});
});

describe('deleteUnreferencedMedia', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('only deletes urls that are not referenced any more', async () => {
		const fetchMock = mockFetch(new Response(null, { status: 204 }));

		await deleteUnreferencedMedia(
			person3,
			[
				'/api/media/people/3/old.png',
				'/api/media/people/3/kept.png',
				'/api/media/people/3/new.png',
				'/api/media/people/3/old.png'
			],
			['/api/media/people/3/kept.png', '/api/media/people/3/new.png', undefined]
		);

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0][0]).toContain('old.png');
	});
});

describe('personMediaUrls', () => {
	it('collects the profile picture and all media urls', () => {
		expect(
			personMediaUrls({
				profile_picture: '/a',
				photos: [{ url: '/b' }],
				videos: [{ url: '/c' }],
				audios: null
			})
		).toEqual(['/a', '/b', '/c']);
	});
});
