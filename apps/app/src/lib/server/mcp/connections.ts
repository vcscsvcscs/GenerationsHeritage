import { allEndedAt, markAllEnded, markEnded } from './ended';
import { mcpEnv } from './paths';

/** What the settings show about an app. */
export type ClientInfo = { name: string; domain: string | null; onThisDevice: boolean };

export type Connection = ClientInfo & {
	id: string;
	/** Unix seconds. */
	connectedAt: number;
	endsAt: number | null;
	canWrite: boolean;
};

type Platform = Readonly<App.Platform> | undefined;

/** Also works while the MCP server is turned off, so that nothing comes back when it is turned on. */
async function openStore(platform: Platform) {
	const env = platform?.env;
	if (!env?.OAUTH_KV) return null;
	const { oauthServers, WRITE_SCOPE } = await import('./oauth');
	const { authorization } = oauthServers(env);
	return { oauth: authorization.getOAuthApi(env), kv: env.OAUTH_KV, WRITE_SCOPE };
}

type Store = NonNullable<Awaited<ReturnType<typeof openStore>>>;

async function grantsOf({ oauth }: Store, userId: number) {
	const grants = [];
	let cursor: string | undefined;
	do {
		const page = await oauth.listUserGrants(String(userId), { cursor });
		grants.push(...page.items);
		cursor = page.cursor;
	} while (cursor !== undefined);
	return grants;
}

/** The apps the user connected, newest first, or null where the MCP server is turned off. */
export async function listConnections(
	platform: Platform,
	userId: number
): Promise<Connection[] | null> {
	const store = mcpEnv(platform) && (await openStore(platform));
	if (!store) return null;
	const [grants, endedAt] = await Promise.all([
		grantsOf(store, userId),
		allEndedAt(store.kv, userId)
	]);
	return grants
		.filter(({ metadata }) => metadata?.connectedAt > endedAt)
		.sort((a, b) => b.createdAt - a.createdAt)
		.map(({ id, metadata, createdAt, expiresAt, scope }) => {
			const { name, domain, onThisDevice } = (metadata ?? {}) as Partial<ClientInfo>;
			return {
				id,
				name: name || '?',
				domain: domain ?? null,
				onThisDevice: onThisDevice === true,
				connectedAt: createdAt,
				endsAt: expiresAt ?? null,
				canWrite: scope.includes(store.WRITE_SCOPE)
			};
		});
}

/** Ends one connection. The id only counts together with the user, so nobody can end another's. */
export async function endConnection(platform: Platform, userId: number, id: string): Promise<void> {
	const store = await openStore(platform);
	if (!store) return;
	await markEnded(store.kv, userId, id);
	await store.oauth.revokeGrant(id, String(userId));
}

export async function endAllConnections(platform: Platform, userId: number): Promise<void> {
	const store = await openStore(platform);
	if (!store) return;
	await markAllEnded(store.kv, userId);
	// They are of no use any more, so this only cleans up.
	try {
		for (const { id } of await grantsOf(store, userId)) {
			await store.oauth.revokeGrant(id, String(userId));
		}
	} catch (error) {
		console.error('Could not remove ended connections', error);
	}
}
