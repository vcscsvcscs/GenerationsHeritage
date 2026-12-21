import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	MAX_PROFILE_PICTURE_SIZE,
	MAX_UPLOAD_SIZE,
	UPLOAD_PART_SIZE,
	uploadPartLength
} from './mediaLimits';
import {
	UploadCancelledError,
	deleteMedia,
	deleteUnreferencedMedia,
	personMediaUrls,
	uploadMedia
} from './uploadMedia';

const person3 = { type: 'person', id: 3 } as const;

const file = new File(['data'], 'me.png', { type: 'image/png' });

/** Mocks fetch for tests that only care about a single response. */
function mockFetch(response: Response | Error) {
	const fetchMock = vi.fn();
	if (response instanceof Error) fetchMock.mockRejectedValue(response);
	else fetchMock.mockResolvedValue(response);
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}

class FakeXhr {
	static instances: FakeXhr[] = [];
	/** Statuses answered in order; the last one repeats. */
	static statuses: number[] = [200];
	upload: { onprogress?: (e: unknown) => void } = {};
	onload?: () => void;
	onerror?: () => void;
	onabort?: () => void;
	status = 0;
	responseText = '';
	responseURL = '';
	/** 'hang' never answers; 'hangOnce' only hangs the next request. */
	static mode: 'ok' | 'hangOnce' | 'hang' = 'ok';
	abort() {
		this.onabort?.();
	}
	method = '';
	url = '';
	headers: Record<string, string> = {};
	sent: unknown;
	constructor() {
		FakeXhr.instances.push(this);
	}
	open(method: string, url: string) {
		this.method = method;
		this.url = url;
	}
	setRequestHeader(k: string, v: string) {
		this.headers[k] = v;
	}
	send(body: Blob) {
		this.sent = body;
		if (FakeXhr.mode === 'hang') return;
		if (FakeXhr.mode === 'hangOnce') {
			FakeXhr.mode = 'ok';
			return;
		}
		this.upload.onprogress?.({ lengthComputable: true, loaded: body.size / 2, total: body.size });
		const index = FakeXhr.instances.indexOf(this);
		this.status = FakeXhr.statuses[Math.min(index, FakeXhr.statuses.length - 1)];
		const partNumber = Number(new URL(this.url, 'http://x').searchParams.get('partNumber'));
		this.responseText = JSON.stringify({ partNumber, etag: `etag-${partNumber}` });
		this.onload?.();
	}
}

const init = (extra: Record<string, unknown> = {}) =>
	Response.json(
		{
			key: 'people/3/k.png',
			uploadId: 'up-1',
			partSize: UPLOAD_PART_SIZE,
			partCount: 1,
			...extra
		},
		{ status: 201 }
	);
const completed = () => Response.json({ url: '/api/media/people/3/k.png' }, { status: 201 });

function sizedFile(size: number, type = 'video/mp4') {
	const f = new File(['x'], 'big.mp4', { type });
	const slices: [number, number][] = [];
	Object.defineProperty(f, 'size', { value: size });
	Object.defineProperty(f, 'slice', {
		value: (start: number, end: number) => {
			slices.push([start, end]);
			return new Blob([new Uint8Array(Math.min(end - start, 8))]);
		}
	});
	return Object.assign(f, { slices });
}

describe('uploadMedia', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		vi.useRealTimers();
		FakeXhr.instances = [];
		FakeXhr.statuses = [200];
		FakeXhr.mode = 'ok';
	});

	it('inits, uploads the part with progress, then completes', async () => {
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		const fetchMock = vi.fn().mockResolvedValueOnce(init()).mockResolvedValueOnce(completed());
		vi.stubGlobal('fetch', fetchMock);
		const onProgress = vi.fn();

		await expect(uploadMedia(person3, file, 'profile_picture', onProgress)).resolves.toBe(
			'/api/media/people/3/k.png'
		);

		expect(fetchMock.mock.calls[0][0]).toBe('/api/person/3/media/upload');
		expect(fetchMock.mock.calls[0][1].method).toBe('POST');
		expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
			contentType: 'image/png',
			size: file.size,
			kind: 'profile_picture'
		});
		const xhr = FakeXhr.instances[0];
		expect(xhr.method).toBe('PUT');
		expect(xhr.url).toBe(
			`/api/person/3/media/upload/part?key=people%2F3%2Fk.png&uploadId=up-1&size=${file.size}&kind=profile_picture&partNumber=1`
		);
		expect(xhr.headers).toEqual({ 'Content-Type': 'application/octet-stream' });
		expect(onProgress).toHaveBeenCalledWith(0.5);
		expect(onProgress).toHaveBeenLastCalledWith(1);
		const [path, completeInit] = fetchMock.mock.calls[1];
		expect(path).toBe(
			`/api/person/3/media/upload/complete?key=people%2F3%2Fk.png&uploadId=up-1&size=${file.size}&kind=profile_picture`
		);
		expect(JSON.parse(completeInit.body)).toEqual({ parts: [{ partNumber: 1, etag: 'etag-1' }] });
	});

	it('splits a large file into sequential parts of the server part size', async () => {
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		const size = 2 * UPLOAD_PART_SIZE + 10;
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init({ partCount: 3 }))
			.mockResolvedValueOnce(completed());
		vi.stubGlobal('fetch', fetchMock);
		const onProgress = vi.fn();

		const big = sizedFile(size);
		await uploadMedia(person3, big, undefined, onProgress);

		expect(big.slices).toEqual([
			[0, UPLOAD_PART_SIZE],
			[UPLOAD_PART_SIZE, 2 * UPLOAD_PART_SIZE],
			[2 * UPLOAD_PART_SIZE, size]
		]);
		big.slices.forEach(([start, end], i) => {
			expect(end - start).toBe(uploadPartLength(size, i + 1));
		});

		expect(
			FakeXhr.instances.map((x) => new URL(x.url, 'http://x').searchParams.get('partNumber'))
		).toEqual(['1', '2', '3']);
		expect(JSON.parse(fetchMock.mock.calls[1][1].body).parts).toHaveLength(3);
		const fractions = onProgress.mock.calls.map(([f]) => f as number);
		expect(fractions).toEqual([...fractions].sort((a, b) => a - b));
		expect(fractions.at(-1)).toBe(1);
	});

	it('accepts exactly 300 MB and rejects larger files without any request', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 500 }));
		vi.stubGlobal('fetch', fetchMock);
		vi.spyOn(console, 'error').mockImplementation(() => {});

		await expect(uploadMedia(person3, sizedFile(MAX_UPLOAD_SIZE + 1))).rejects.toThrow(/.+/);
		expect(fetchMock).not.toHaveBeenCalled();

		await expect(uploadMedia(person3, sizedFile(MAX_UPLOAD_SIZE))).rejects.toThrow(/.+/);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('uses distinct messages for too large, unsupported and failed uploads', async () => {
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

	it('retries a failed part and then succeeds', async () => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		FakeXhr.statuses = [500, 502, 200];
		const fetchMock = vi.fn().mockResolvedValueOnce(init()).mockResolvedValueOnce(completed());
		vi.stubGlobal('fetch', fetchMock);

		const result = uploadMedia(person3, file);
		await vi.runAllTimersAsync();

		await expect(result).resolves.toBe('/api/media/people/3/k.png');
		expect(FakeXhr.instances).toHaveLength(3);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('aborts the upload after a part keeps failing', async () => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		FakeXhr.statuses = [500];
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init())
			.mockResolvedValueOnce(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);

		const result = uploadMedia(person3, file).catch((e: Error) => e);
		await vi.runAllTimersAsync();

		expect(await result).toBeInstanceOf(Error);
		expect(FakeXhr.instances).toHaveLength(3);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(fetchMock.mock.calls[1][0]).toBe(
			'/api/person/3/media/upload?key=people%2F3%2Fk.png&uploadId=up-1'
		);
		expect(fetchMock.mock.calls[1][1].method).toBe('DELETE');
	});

	it('does not retry client errors and aborts', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		FakeXhr.statuses = [403];
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init())
			.mockResolvedValueOnce(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);

		await expect(uploadMedia(person3, file)).rejects.toThrow(/.+/);

		expect(FakeXhr.instances).toHaveLength(1);
		expect(fetchMock.mock.calls[1][1].method).toBe('DELETE');
	});

	it('aborts and surfaces a complete rejection', async () => {
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init())
			.mockResolvedValueOnce(new Response(null, { status: 415 }))
			.mockResolvedValue(new Response(null, { status: 500 }));
		vi.stubGlobal('fetch', fetchMock);

		await expect(uploadMedia(person3, file)).rejects.toThrow(/.+/);
		expect(fetchMock.mock.calls[2][1].method).toBe('DELETE');
	});

	it('rejects an empty file with its own message, without any request', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const tooLarge = await uploadMedia(person3, sizedFile(MAX_UPLOAD_SIZE + 1)).catch(
			(e: Error) => e
		);

		const empty = await uploadMedia(person3, new File([], 'e.png', { type: 'image/png' })).catch(
			(e: Error) => e
		);

		expect(empty).toBeInstanceOf(Error);
		expect((empty as Error).message).not.toBe((tooLarge as Error).message);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('limits profile pictures to 25 MB before sending anything', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 500 }));
		vi.stubGlobal('fetch', fetchMock);
		vi.spyOn(console, 'error').mockImplementation(() => {});

		await expect(
			uploadMedia(person3, sizedFile(MAX_PROFILE_PICTURE_SIZE + 1, 'image/png'), 'profile_picture')
		).rejects.toThrow(/.+/);
		expect(fetchMock).not.toHaveBeenCalled();

		await expect(
			uploadMedia(person3, sizedFile(MAX_PROFILE_PICTURE_SIZE, 'image/png'), 'profile_picture')
		).rejects.toThrow(/.+/);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it.each(['image/svg+xml', 'IMAGE/SVG+XML', 'text/html', ''])(
		'rejects the type "%s" without any request',
		async (type) => {
			const fetchMock = vi.fn();
			vi.stubGlobal('fetch', fetchMock);

			await expect(uploadMedia(person3, new File(['x'], 'a', { type }))).rejects.toThrow(/.+/);
			expect(fetchMock).not.toHaveBeenCalled();
		}
	);

	it('rejects non-image types for profile pictures', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);

		await expect(
			uploadMedia(person3, new File(['x'], 'a.mp4', { type: 'video/mp4' }), 'profile_picture')
		).rejects.toThrow(/.+/);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('shows a session expired message on a 401 and on redirects, and never a SyntaxError', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const messages: string[] = [];
		const collect = async () =>
			messages.push(await uploadMedia(person3, file).catch((e: Error) => e.message));

		mockFetch(Response.json({ msg: 'not authenticated' }, { status: 401 }));
		await collect();
		const redirected = new Response('<html>login</html>', { status: 200 });
		Object.defineProperty(redirected, 'redirected', { value: true });
		mockFetch(redirected);
		await collect();
		mockFetch(new Response('<html>login</html>', { status: 200 }));
		await collect();

		expect(messages[0]).toBe(messages[1]);
		expect(messages.join()).not.toMatch(/JSON|Unexpected|Syntax/i);
		expect(messages[2]).not.toBe(messages[0]);
		expect(new Set(messages).size).toBe(2);
	});

	it('treats a 401 on a part as session expiry, without retrying, and aborts', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		FakeXhr.statuses = [401];
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init())
			.mockResolvedValueOnce(new Response(null, { status: 401 }));
		vi.stubGlobal('fetch', fetchMock);

		await expect(uploadMedia(person3, file)).rejects.toThrow(/.+/);
		expect(FakeXhr.instances).toHaveLength(1);
		expect(fetchMock.mock.calls[1][1].method).toBe('DELETE');
	});

	it('aborts and retries a part that stalls for 60 seconds', async () => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		FakeXhr.mode = 'hangOnce';
		const fetchMock = vi.fn().mockResolvedValueOnce(init()).mockResolvedValueOnce(completed());
		vi.stubGlobal('fetch', fetchMock);

		const result = uploadMedia(person3, file);
		await vi.advanceTimersByTimeAsync(59_000);
		expect(FakeXhr.instances).toHaveLength(1);
		await vi.runAllTimersAsync();

		await expect(result).resolves.toBe('/api/media/people/3/k.png');
		expect(FakeXhr.instances).toHaveLength(2);
	});

	it('restarts the stall timer on every progress event', async () => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		FakeXhr.mode = 'hang';
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init())
			.mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
		const controller = new AbortController();
		const aborted = vi.spyOn(FakeXhr.prototype, 'abort');

		const result = uploadMedia(person3, file, undefined, undefined, controller.signal).catch(
			(e) => e
		);
		await vi.advanceTimersByTimeAsync(50_000);
		FakeXhr.instances[0].upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 });
		await vi.advanceTimersByTimeAsync(50_000);
		expect(aborted).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(11_000);
		expect(aborted).toHaveBeenCalledTimes(1);

		controller.abort();
		await vi.runAllTimersAsync();
		expect(await result).toBeInstanceOf(Error);
	});

	it('retries a failed complete and returns the url', async () => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init())
			.mockRejectedValueOnce(new TypeError('Failed to fetch'))
			.mockResolvedValueOnce(new Response(null, { status: 503 }))
			.mockResolvedValueOnce(completed());
		vi.stubGlobal('fetch', fetchMock);

		const result = uploadMedia(person3, file);
		await vi.runAllTimersAsync();

		await expect(result).resolves.toBe('/api/media/people/3/k.png');
		expect(fetchMock).toHaveBeenCalledTimes(4);
		expect(fetchMock.mock.calls[3][0]).toContain('/complete?');
	});

	it('aborts and deletes the object when complete keeps failing', async () => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init())
			.mockRejectedValue(new TypeError('Failed to fetch'));
		vi.stubGlobal('fetch', fetchMock);

		const result = uploadMedia(person3, file).catch((e) => e);
		await vi.runAllTimersAsync();

		expect(await result).toBeInstanceOf(Error);
		const calls = fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${url}`);
		expect(
			calls.slice(1, 4).every((c) => c.startsWith('POST /api/person/3/media/upload/complete?'))
		).toBe(true);
		expect(calls[4]).toBe('DELETE /api/person/3/media/upload?key=people%2F3%2Fk.png&uploadId=up-1');
		expect(calls[5]).toBe('DELETE /api/person/3/media?key=people%2F3%2Fk.png');
		expect(calls).toHaveLength(6);
	});

	it('does not retry a rejected complete', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init())
			.mockResolvedValueOnce(new Response(null, { status: 415 }))
			.mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);

		await expect(uploadMedia(person3, file)).rejects.toThrow(/.+/);
		expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('/complete?'))).toHaveLength(1);
	});

	it('cancels an in-flight part, aborts on the server and throws a cancellation error', async () => {
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		FakeXhr.mode = 'hang';
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init())
			.mockResolvedValueOnce(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);
		const controller = new AbortController();

		const result = uploadMedia(person3, file, undefined, undefined, controller.signal);
		await vi.waitFor(() => expect(FakeXhr.instances).toHaveLength(1));
		controller.abort();

		await expect(result).rejects.toBeInstanceOf(UploadCancelledError);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(fetchMock.mock.calls[1][1].method).toBe('DELETE');
		expect(FakeXhr.instances).toHaveLength(1);
	});

	it('deletes the finished object and throws when cancelled during complete', async () => {
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		const controller = new AbortController();
		let finish!: (r: Response) => void;
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init())
			.mockReturnValueOnce(new Promise<Response>((resolve) => (finish = resolve)))
			.mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);

		const result = uploadMedia(person3, file, undefined, undefined, controller.signal);
		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
		controller.abort();
		finish(completed());

		await expect(result).rejects.toBeInstanceOf(UploadCancelledError);
		expect(fetchMock).toHaveBeenCalledTimes(3);
		expect(fetchMock.mock.calls[2][0]).toBe('/api/person/3/media?key=people%2F3%2Fk.png');
		expect(fetchMock.mock.calls[2][1].method).toBe('DELETE');
	});

	it('does nothing when the signal is already aborted', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const controller = new AbortController();
		controller.abort();

		await expect(
			uploadMedia(person3, file, undefined, undefined, controller.signal)
		).rejects.toBeInstanceOf(UploadCancelledError);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('does not abort when init itself is rejected', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 403 }));
		vi.stubGlobal('fetch', fetchMock);

		await expect(uploadMedia(person3, file)).rejects.toThrow(/.+/);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('uploads recipe photos through the recipe endpoints as images, without a kind', async () => {
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(init({ key: 'recipes/9/k.png' }))
			.mockResolvedValueOnce(Response.json({ url: '/api/media/recipes/9/k.png' }, { status: 201 }));
		vi.stubGlobal('fetch', fetchMock);

		await expect(uploadMedia({ type: 'recipe', id: '9' }, file)).resolves.toBe(
			'/api/media/recipes/9/k.png'
		);

		expect(fetchMock.mock.calls[0][0]).toBe('/api/recipe/9/media/upload');
		expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
			contentType: 'image/png',
			size: file.size
		});
		expect(FakeXhr.instances[0].url).toBe(
			`/api/recipe/9/media/upload/part?key=recipes%2F9%2Fk.png&uploadId=up-1&size=${file.size}&partNumber=1`
		);
		expect(fetchMock.mock.calls[1][0]).toBe(
			`/api/recipe/9/media/upload/complete?key=recipes%2F9%2Fk.png&uploadId=up-1&size=${file.size}`
		);
	});

	it('limits recipe uploads to 25 MB images before sending anything', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 500 }));
		vi.stubGlobal('fetch', fetchMock);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const recipe = { type: 'recipe', id: 9 } as const;

		await expect(
			uploadMedia(recipe, sizedFile(MAX_PROFILE_PICTURE_SIZE + 1, 'image/png'))
		).rejects.toThrow(/.+/);
		await expect(
			uploadMedia(recipe, new File(['x'], 'a.mp4', { type: 'video/mp4' }))
		).rejects.toThrow(/.+/);
		expect(fetchMock).not.toHaveBeenCalled();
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

	it('logs a redirect (expired session) as a failure', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const redirected = new Response('login', { status: 200 });
		Object.defineProperty(redirected, 'redirected', { value: true });
		mockFetch(redirected);

		await expect(deleteMedia(person3, '/api/media/people/3/abc.png')).resolves.toBeUndefined();
		expect(logged).toHaveBeenCalled();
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

describe('recipe delete target', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('deletes through the recipe endpoint', async () => {
		const fetchMock = mockFetch(new Response(null, { status: 204 }));
		await deleteMedia({ type: 'recipe', id: '9' }, '/api/media/recipes/9/x.png');
		expect(fetchMock.mock.calls[0][0]).toBe('/api/recipe/9/media?key=recipes%2F9%2Fx.png');
	});
});
