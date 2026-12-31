import type { KVNamespace } from '@cloudflare/workers-types';
import { encodeBase32, encodeHexLowerCase } from '@oslojs/encoding';
import { sha256 } from '@oslojs/crypto/sha2';

import type { RequestEvent } from '@sveltejs/kit';

// in seconds
const EXPIRATION_TTL: number = 60 * 60 * 24 * 7;

export async function validateSessionToken(
	token: string,
	sessions: KVNamespace
): Promise<SessionValidationResult> {
	// The store also holds unfinished registrations.
	if (!/^\d+:/.test(token)) return null;
	const session: Session | null = await sessions.get(token, { type: 'json' });
	if (!session) {
		return null;
	}

	return session;
}

export async function invalidateSession(sessionId: string, sessions: KVNamespace): Promise<void> {
	await sessions.delete(sessionId);
}

export async function invalidateUserSessions(userId: number, sessions: KVNamespace): Promise<void> {
	let cursor: string | undefined;
	do {
		const page = await sessions.list({ prefix: `${userId}:`, cursor });
		for (const key of page.keys) {
			await sessions.delete(key.name);
		}
		cursor = page.list_complete ? undefined : page.cursor;
	} while (cursor !== undefined);
}

/** Remembers in the session which privacy notice was accepted, so that not every request has to ask. */
export async function rememberNotice(
	session: Session,
	version: string,
	sessions: KVNamespace
): Promise<void> {
	session.noticeVersion = version;
	const secondsLeft = Math.ceil((session.expiresAt - Date.now()) / 1000);
	// KV does not take a shorter life than a minute.
	await sessions.put(session.id, JSON.stringify(session), {
		expirationTtl: Math.max(secondsLeft, 60)
	});
}

export function setSessionTokenCookie(
	event: RequestEvent,
	token: string,
	expiresAt: EpochTimeStamp
): void {
	event.cookies.set('session', token, {
		httpOnly: true,
		path: '/',
		secure: import.meta.env.PROD,
		sameSite: 'lax',
		expires: new Date(expiresAt)
	});
}

export function deleteSessionTokenCookie(event: RequestEvent): void {
	event.cookies.set('session', '', {
		httpOnly: true,
		path: '/',
		secure: import.meta.env.PROD,
		sameSite: 'lax',
		maxAge: 0
	});
}

export function generateSessionToken(userId: string): string {
	const tokenBytes = new Uint8Array(20);
	crypto.getRandomValues(tokenBytes);
	const token = encodeBase32(tokenBytes).toLowerCase();
	return `${userId}:${encodeHexLowerCase(sha256(new TextEncoder().encode(token)))}`;
}

export async function createSession(
	token: string,
	userId: number,
	sessions: KVNamespace,
	noticeVersion?: string
): Promise<Session> {
	const session: Session = {
		id: token,
		userId,
		expiresAt: Date.now() + 1000 * EXPIRATION_TTL,
		noticeVersion
	};
	await sessions.put(token, JSON.stringify(session), { expirationTtl: EXPIRATION_TTL });

	return session;
}

export interface Session {
	id: string;
	expiresAt: EpochTimeStamp;
	userId: number;
	noticeVersion?: string;
}

type SessionValidationResult = Session | null;
