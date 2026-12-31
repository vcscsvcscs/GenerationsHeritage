import { vi } from 'vitest';

type EventOptions = {
	userId?: number | null;
	params?: Record<string, string>;
	url?: string;
	body?: unknown;
	rawBody?: string;
};

export function makeEvent<E>({
	userId = 7,
	params = {},
	url = 'http://localhost/',
	body,
	rawBody
}: EventOptions = {}): E {
	const payload = rawBody ?? (body === undefined ? undefined : JSON.stringify(body));
	return {
		locals: { session: userId === null ? null : { id: 's', expiresAt: 0, userId } },
		params,
		url: new URL(url),
		request: new Request(url, { method: 'POST', body: payload })
	} as unknown as E;
}

/** Cookies as a browser would keep them, for checking what is left. */
export function makeCookies(values: Record<string, string> = {}) {
	const jar = new Map(Object.entries(values));
	return {
		jar,
		get: (name: string) => jar.get(name),
		set: vi.fn((name: string, value: string, options?: { maxAge?: number }) => {
			if (options?.maxAge === 0) jar.delete(name);
			else jar.set(name, value);
		}),
		delete: vi.fn((name: string) => void jar.delete(name))
	};
}

export const upstreamOk = (data?: unknown, status = 200) => ({
	data,
	response: new Response(null, { status })
});

export const upstreamFail = (error: unknown, status: number) => ({
	error,
	response: new Response(null, { status })
});
