import { vi } from 'vitest';
import { NOTICE_VERSION } from '$lib/privacy/version';

type Request = { params: { path?: { id: unknown }; header: object }; body?: unknown };

/** What the db-adapter answers, by method and path. A number is an error with that status. */
export type Answers = Record<string, unknown>;

export const answers: Answers = {};
export const requests = vi.fn<(endpoint: string, request: Request) => void>();

const respond = (method: string) => async (path: string, request: Request) => {
	const endpoint = `${method} ${path}`;
	requests(endpoint, request);
	const answer = answers[endpoint];
	if (answer instanceof Error) throw answer;
	return typeof answer === 'number'
		? {
				error: { msg: `internal detail ${answer}` },
				response: new Response(null, { status: answer })
			}
		: { data: answer, response: new Response(null, { status: answer === undefined ? 500 : 200 }) };
};

/** Stands in for $lib/api/client. */
export const client = { GET: respond('GET'), POST: respond('POST'), PATCH: respond('PATCH') };

export function resetAnswers(): void {
	for (const key of Object.keys(answers)) delete answers[key];
	answers['GET /settings'] = { notice_version: NOTICE_VERSION };
	answers['GET /managed_profiles'] = { managed: [] };
	requests.mockClear();
}

const USER = 7;

async function rpc(method: string, params: object, canWrite: boolean) {
	const { serveMcp } = await import('./server');
	const response = await serveMcp(
		new Request('https://app.example/mcp', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Accept: 'application/json, text/event-stream'
			},
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
		}),
		{ userId: USER, origin: 'https://app.example', canWrite },
		{ token: 't', scope: ['family:read'] } as never
	);
	const text = await response.text();
	return JSON.parse(/^data: (.*)$/m.exec(text)?.[1] ?? text).result;
}

export const listTools = async (canWrite = false) => (await rpc('tools/list', {}, canWrite)).tools;

/** Runs a tool the way a client does. An error comes back as its text. */
export async function use(name: string, input: object = {}, canWrite = false) {
	const { content, isError } = await rpc('tools/call', { name, arguments: input }, canWrite);
	return isError ? { error: content[0].text as string } : JSON.parse(content[0].text);
}
