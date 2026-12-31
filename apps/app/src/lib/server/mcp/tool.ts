import type { McpServer } from '@modelcontextprotocol/server';
import type { z } from 'zod';
import { client } from '$lib/api/client';
import { NOTICE_VERSION } from '$lib/privacy/version';
import { userHeader } from '$lib/server/proxy';

/** Whose account is connected. Only ever taken from the token, never from what a tool is asked. */
export type Viewer = { userId: number; origin: string };

/** A sentence for the model, which it can act on. Anything else that is thrown is not told. */
export class ToolError extends Error {}

const UNAVAILABLE = 'The family tree could not be read right now. Try again later.';

/** The answer of the db-adapter, which decides what the user may see. */
export async function read<T>(
	what: string,
	request: Promise<{ data?: T; response: Response }>
): Promise<T> {
	const { data, response } = await request;
	// The db-adapter does not always tell these apart, so neither do we.
	if ([401, 403, 404].includes(response.status)) {
		throw new ToolError(`${what} does not exist, or the user may not see it.`);
	}
	if (!response.ok || data === undefined) throw new Error(`db-adapter answered ${response.status}`);
	return data;
}

/** The app itself asks for the current notice before showing anything, so this does too. */
async function requireNotice({ userId, origin }: Viewer): Promise<void> {
	const settings = await read(
		'The connected account',
		client.GET('/settings', { params: { header: userHeader(userId) } })
	);
	if (settings.notice_version !== NOTICE_VERSION) {
		throw new ToolError(
			`The user has to accept the current privacy notice first, at ${origin}/accept-privacy. Then try again.`
		);
	}
}

const MAX_TEXT = 8_000;
const MAX_PAGE = 30_000;

const toText = (result: object) =>
	JSON.stringify(result, (_key, value) =>
		typeof value === 'string' && value.length > MAX_TEXT
			? `${value.slice(0, MAX_TEXT)} [cut, the rest is in the app]`
			: value
	);

/** As many of the items as fit into an answer, and how to get the others. */
export function page<K extends string>(key: K, items: object[], offset: number) {
	const shown: object[] = [];
	let size = 0;
	for (const item of items.slice(offset)) {
		size += toText(item).length;
		if (shown.length > 0 && size > MAX_PAGE) break;
		shown.push(item);
	}
	const next = offset + shown.length;
	return {
		total: items.length,
		[key]: shown,
		...(next < items.length && { next_offset: next })
	};
}

type ReadingTool<S extends z.ZodObject> = { title: string; description: string; input: S };

/** Adds a tool that only reads. The log never holds what was asked or answered. */
export function addReadingTool<S extends z.ZodObject>(
	server: McpServer,
	viewer: Viewer,
	name: string,
	{ title, description, input }: ReadingTool<S>,
	run: (input: z.output<S>) => Promise<object>
): void {
	const answer = async (given: z.output<S>) => {
		const started = Date.now();
		let status = 'ok';
		try {
			await requireNotice(viewer);
			return { content: [{ type: 'text' as const, text: toText(await run(given)) }] };
		} catch (error) {
			const expected = error instanceof ToolError;
			status = expected ? 'refused' : 'failed';
			if (!expected) console.error(`MCP tool ${name} failed`, error);
			return {
				isError: true,
				content: [{ type: 'text' as const, text: expected ? error.message : UNAVAILABLE }]
			};
		} finally {
			const ms = Date.now() - started;
			console.log(JSON.stringify({ mcp_tool: name, user: viewer.userId, status, ms }));
		}
	};
	server.registerTool(
		name,
		{
			title,
			description,
			inputSchema: input,
			annotations: { readOnlyHint: true, openWorldHint: false }
		},
		answer as never
	);
}
