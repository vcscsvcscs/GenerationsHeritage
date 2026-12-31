import { KVNamespace } from '@cloudflare/workers-types';
// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		interface Locals {
			session: Session | null;
		}
		interface Platform {
			env: {
				GH_MEDIA: R2Bucket;
				GH_SESSIONS: KVNamespace;
				/** Clients and tokens of the MCP server. */
				OAUTH_KV?: KVNamespace;
				/** 'true' turns the MCP server on. */
				MCP_ENABLED?: string;
				/** The address of the app without a path, as MCP clients know it. */
				APP_ORIGIN?: string;
				/** 'true' lets MCP clients register that have no metadata document. Claude has one. */
				MCP_OPEN_REGISTRATION?: string;
			};
			cf: CfProperties;
			/** Only in tests: the adapter names it context. */
			ctx: ExecutionContext;
			context: ExecutionContext;
		}
	}
}

export {};
