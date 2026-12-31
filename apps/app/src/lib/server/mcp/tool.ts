import type { McpServer } from '@modelcontextprotocol/server';
import type { z } from 'zod';
import { client } from '$lib/api/client';
import { NOTICE_VERSION } from '$lib/privacy/version';
import { userHeader } from '$lib/server/proxy';

/** Whose account is connected. Only ever taken from the token, never from what a tool is asked. */
export type Viewer = { userId: number; origin: string; canWrite: boolean };

/** A sentence for the model, which it can act on. Anything else that is thrown is not told. */
export class ToolError extends Error {}

const UNAVAILABLE = 'The family tree could not be read right now. Try again later.';
const UNCERTAIN =
	'This failed, and it is not known whether it was saved. Look it up before trying again.';

/** The answer of the db-adapter, which decides what the user may see. */
export async function read<T>(
	what: string,
	request: Promise<{ data?: T; response: Response }>
): Promise<T> {
	const { data, response } = await request;
	// The db-adapter does not always tell these apart, nor from some failures, so neither do we.
	if ([401, 403, 404].includes(response.status)) {
		throw new ToolError(
			`${what} could not be opened. Most likely it does not exist, or the user may not see it. If it was just there, try again later.`
		);
	}
	if (!response.ok || data === undefined) throw new Error(`db-adapter answered ${response.status}`);
	return data;
}

/** The answer to a change. The db-adapter checks who may do it, and what is wrong with it. */
export async function write<T>(
	what: string,
	request: Promise<{ data?: T; error?: unknown; response: Response }>
): Promise<T> {
	const { data, error, response } = await request;
	if (response.status === 400) {
		const reason = (error as { msg?: unknown } | undefined)?.msg;
		throw new ToolError(`Not saved: ${String(reason ?? 'something is not valid').slice(0, 300)}`);
	}
	if (response.status === 409) {
		throw new ToolError(
			'Not saved, as it was changed meanwhile. Read it again, and ask the user if the change still makes sense.'
		);
	}
	if ([401, 403, 404].includes(response.status)) {
		throw new ToolError(
			`Not saved. Most likely ${what} does not exist, or the user may not change it.`
		);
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

const CUT = '[cut, the rest is in the app]';

const toText = (result: object) =>
	JSON.stringify(result, (_key, value) =>
		typeof value === 'string' && value.length > MAX_TEXT
			? `${value.slice(0, MAX_TEXT)} ${CUT}`
			: value
	);

const isLong = (value: unknown): boolean =>
	typeof value === 'string' ? value.length > MAX_TEXT : Array.isArray(value) && value.some(isLong);

/** Otherwise a text of which only a part was read would replace the whole one. */
export function refuseReplacingCutTexts(stored: object, changes: object): void {
	const cut = Object.keys(changes).filter((key) =>
		isLong((stored as Record<string, unknown>)[key])
	);
	if (cut.length > 0) {
		throw new ToolError(
			`Not saved: ${cut.join(', ')} is longer than what can be read here, so the rest would be lost. The user can change it in the app.`
		);
	}
}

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

type Tool<S extends z.ZodObject> = { title: string; description: string; input: S };

type Annotations = { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean };

/** The log never holds what was asked or answered. */
function addTool<S extends z.ZodObject>(
	server: McpServer,
	viewer: Viewer,
	name: string,
	{ title, description, input }: Tool<S>,
	annotations: Annotations,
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
			const unexpected = annotations.readOnlyHint ? UNAVAILABLE : UNCERTAIN;
			const text = expected ? error.message : unexpected;
			return {
				isError: true,
				content: [{ type: 'text' as const, text }]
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
			annotations: { ...annotations, openWorldHint: false }
		},
		answer as never
	);
}

export function addReadingTool<S extends z.ZodObject>(
	server: McpServer,
	viewer: Viewer,
	name: string,
	tool: Tool<S>,
	run: (input: z.output<S>) => Promise<object>
): void {
	addTool(server, viewer, name, tool, { readOnlyHint: true }, run);
}

/** Adds a tool that adds or changes something, if the person allowed that when connecting. */
export function addWritingTool<S extends z.ZodObject>(
	server: McpServer,
	viewer: Viewer,
	name: string,
	{
		replaces,
		...tool
	}: Tool<S> & { /** Whether something that is there can be lost. */ replaces: boolean },
	run: (input: z.output<S>) => Promise<object>
): void {
	if (!viewer.canWrite) return;
	addTool(
		server,
		viewer,
		name,
		tool,
		{ readOnlyHint: false, destructiveHint: replaces, idempotentHint: replaces },
		run
	);
}
