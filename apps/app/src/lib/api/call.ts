/** `body` is the error answer of the server, if it sent one. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; body?: unknown };

/** Fetches json and never throws. The status is 0 when the server could not be reached. */
export async function call<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
	try {
		const response = await fetch(url, init);
		if (!response.ok) {
			const body = await response.json().catch(() => undefined);
			return { ok: false, status: response.status, body };
		}
		const text = await response.text();
		return { ok: true, data: (text ? JSON.parse(text) : undefined) as T };
	} catch (e) {
		console.error('API request failed:', url, e);
		return { ok: false, status: 0 };
	}
}

export const json = (method: string, body: unknown): RequestInit => ({
	method,
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify(body)
});
