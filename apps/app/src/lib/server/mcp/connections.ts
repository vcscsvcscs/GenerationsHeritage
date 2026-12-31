import { mcpEnv } from './paths';

/** What is kept with a connection to show it in the settings. */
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
	// Reading and ending connections does not depend on the address.
	const { authorization } = oauthServers(env.APP_ORIGIN || 'https://localhost');
	return { oauth: authorization.getOAuthApi(env), WRITE_SCOPE };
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
	return (await grantsOf(store, userId))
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
	await store?.oauth.revokeGrant(id, String(userId));
}

export async function endAllConnections(platform: Platform, userId: number): Promise<void> {
	const store = await openStore(platform);
	if (!store) return;
	for (const { id } of await grantsOf(store, userId)) {
		await store.oauth.revokeGrant(id, String(userId));
	}
}
