export type ProxyResult = { data?: unknown; error?: unknown; response: Response };

export const jsonResponse = (body: unknown, status: number): Response =>
	new Response(body === undefined ? null : JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});

export const toResponse = ({ data, error, response }: ProxyResult): Response =>
	jsonResponse(response.ok ? data : error, response.status);

/** For health data, which no cache may keep. */
export function noStore(response: Response): Response {
	response.headers.set('Cache-Control', 'no-store');
	return response;
}

export const badRequest = (msg: string): Response => jsonResponse({ msg }, 400);

export async function readJson<T>(request: Request): Promise<T | null> {
	try {
		return (await request.json()) as T;
	} catch {
		return null;
	}
}

export function withSession<E extends { locals: App.Locals }>(
	handler: (event: E, userId: number) => Promise<Response>
): (event: E) => Promise<Response> {
	return (event) =>
		event.locals.session === null
			? Promise.resolve(jsonResponse({ msg: 'Unauthorized' }, 401))
			: handler(event, event.locals.session.userId);
}

export function withSessionAndId<E extends { locals: App.Locals; params: { ID: string } }>(
	handler: (event: E, userId: number, id: number) => Promise<Response>
): (event: E) => Promise<Response> {
	return withSession<E>((event, userId) => {
		const id = Number(event.params.ID);
		return event.params.ID !== '' && Number.isInteger(id) && id >= 0
			? handler(event, userId, id)
			: Promise.resolve(badRequest('Invalid ID'));
	});
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Like withSessionAndId, for what is identified by a uuid, such as life events. */
export function withSessionAndUuid<E extends { locals: App.Locals; params: { ID: string } }>(
	handler: (event: E, userId: number, id: string) => Promise<Response>
): (event: E) => Promise<Response> {
	return withSession<E>((event, userId) =>
		UUID.test(event.params.ID)
			? handler(event, userId, event.params.ID)
			: Promise.resolve(badRequest('Invalid ID'))
	);
}

/** Reads a comment from the request, or returns null if there is no text in it. */
export async function readMessage(request: Request): Promise<string | null> {
	const body = await readJson<{ message?: unknown }>(request);
	return typeof body?.message === 'string' && body.message.trim() !== '' ? body.message : null;
}

export const userHeader = (userId: number) => ({ 'X-User-ID': userId });
