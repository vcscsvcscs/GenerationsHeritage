import { dev } from '$app/environment';
import { v4 as uuidv4 } from 'uuid';
import {
	UPLOAD_PART_SIZE,
	isMediaKind,
	maxUploadSize,
	uploadPartCount,
	uploadPartLength,
	type MediaKind
} from '$lib/media/mediaLimits';
import { extensionFor, isAllowedMediaType, normalizeContentType } from '$lib/media/mediaTypes';
import { requireEditEvent } from '$lib/server/eventAccess';
import {
	deleteMediaKey,
	isEventId,
	json,
	mediaPrefix,
	parseMediaKey,
	requireManage,
	unauthenticated,
	type MediaId,
	type MediaScope
} from '$lib/server/media';
import { requireManageRecipe } from '$lib/server/recipeAccess';

/**
 * Chunked (R2 multipart) uploads, shared by every media scope. A route passes the scope's
 * config; every call re-checks the session and manage permission and validates the key
 * against the scope and entity id in the route.
 */
export interface MultipartScope<Id extends MediaId> {
	scope: MediaScope;
	/** Used in error messages. */
	entity: 'person' | 'recipe' | 'life event';
	/** Reads the id from the route, null when malformed. */
	parseId(id: string): Id | null;
	/** Returns an error response, or null when the user may manage the entity. */
	requireManage(id: Id, userId: number): Promise<Response | null>;
	/** Kinds the client may declare. */
	allowedKinds: readonly MediaKind[];
	/** Kind applied when the client declares none (e.g. recipes accept images only). */
	defaultKind: MediaKind | null;
}

const integer = (id: string, min: number): number | null =>
	Number.isSafeInteger(Number(id)) && Number(id) >= min ? Number(id) : null;

export const personUploads: MultipartScope<number> = {
	scope: 'people',
	entity: 'person',
	parseId: (id) => integer(id, 0),
	requireManage,
	allowedKinds: ['profile_picture'],
	defaultKind: null
};

/** Recipes: images only, so the image ceiling (25 MB) applies to every recipe upload. */
export const recipeUploads: MultipartScope<number> = {
	scope: 'recipes',
	entity: 'recipe',
	parseId: (id) => integer(id, 1),
	requireManage: requireManageRecipe,
	allowedKinds: [],
	defaultKind: 'image'
};

/** Life events: photos, videos and audio, with the general ceiling. */
export const eventUploads: MultipartScope<string> = {
	scope: 'events',
	entity: 'life event',
	parseId: (id) => (isEventId(id) ? id : null),
	requireManage: requireEditEvent,
	allowedKinds: [],
	defaultKind: null
};

/** R2 upload ids are opaque url-safe-ish tokens; reject anything else before using them. */
export const UPLOAD_ID_PATTERN = /^[A-Za-z0-9+/=_.~-]{1,1024}$/;

export type UploadEvent = {
	params: { ID: string };
	locals: { session: { userId: number } | null };
	platform?: { env?: { GH_MEDIA?: R2Bucket } };
	url: URL;
	request: Request;
};

export interface AuthorizedUpload {
	bucket: R2Bucket;
	userId: number;
	key: string;
	uploadId: string;
	/** Declared size from the query string. Untrusted: only used to derive part lengths. */
	size: number;
	/** Effective kind (declared by the client or the scope's default). */
	kind: MediaKind | null;
	partCount: number;
}

/** Rejects simple cross-site requests: JSON and octet-stream bodies force a CORS preflight. */
function hasContentType(request: Request, expected: string): boolean {
	return (request.headers.get('content-type') ?? '').toLowerCase().startsWith(expected);
}

/** Resolves the kind a client declared, or an error response when the scope does not allow it. */
function resolveKind(
	config: Pick<MultipartScope<never>, 'allowedKinds' | 'defaultKind'>,
	declared: unknown
): Response | MediaKind | null {
	if (declared === null || declared === undefined) return config.defaultKind;
	if (!isMediaKind(declared) || !config.allowedKinds.includes(declared)) {
		return json({ msg: 'invalid kind' }, 400);
	}
	return declared;
}

/** Session, bucket binding and entity id shared by every upload endpoint. */
function getUploadContext<Id extends MediaId>(
	event: Pick<UploadEvent, 'params' | 'locals' | 'platform'>,
	config: MultipartScope<Id>
): Response | { bucket: R2Bucket; id: Id; userId: number } {
	if (event.locals.session === null) {
		return unauthenticated();
	}

	const bucket = event.platform?.env?.GH_MEDIA;
	if (!bucket) {
		return new Response('Server configuration error. GH_MEDIA R2 bucket missing', {
			status: 500
		});
	}

	const id = config.parseId(event.params.ID);
	if (id === null) {
		return json({ msg: `invalid ${config.entity} id` }, 400);
	}

	return { bucket, id, userId: event.locals.session.userId };
}

/**
 * Shared gate for every follow-up call of a chunked upload (part, complete, abort).
 * Re-checks the session and manage permission each time, and requires the key to be
 * a well-formed media key that belongs to the entity in the route.
 */
async function authorizeUpload<Id extends MediaId>(
	event: UploadEvent,
	config: MultipartScope<Id>,
	opts: { needSize: boolean }
): Promise<Response | AuthorizedUpload> {
	const context = getUploadContext(event, config);
	if (context instanceof Response) {
		return context;
	}
	const { bucket, id, userId } = context;

	const key = event.url.searchParams.get('key') ?? '';
	const parsed = parseMediaKey(key);
	if (parsed?.scope !== config.scope || parsed.id !== id) {
		return json({ msg: 'invalid media key' }, 400);
	}

	const uploadId = event.url.searchParams.get('uploadId') ?? '';
	if (!UPLOAD_ID_PATTERN.test(uploadId)) {
		return json({ msg: 'invalid upload id' }, 400);
	}

	const kind = resolveKind(config, event.url.searchParams.get('kind'));
	if (kind instanceof Response) {
		return kind;
	}

	let size = 0;
	if (opts.needSize) {
		const rawSize = event.url.searchParams.get('size') ?? '';
		size = /^\d{1,10}$/.test(rawSize) ? Number(rawSize) : NaN;
		if (!Number.isSafeInteger(size) || size <= 0 || size > maxUploadSize(kind)) {
			return json({ msg: 'invalid size' }, 400);
		}
	}

	const denied = await config.requireManage(id, userId);
	if (denied) {
		return denied;
	}

	return { bucket, userId, key, uploadId, size, kind, partCount: uploadPartCount(size) };
}

/**
 * Starts a chunked upload. The object key is generated here, never taken from the client.
 * What was declared (size, uploader, kind) is stored as custom metadata on the multipart
 * upload and is re-verified against the assembled object when the upload completes.
 */
export async function startUpload<Id extends MediaId>(
	event: UploadEvent,
	config: MultipartScope<Id>
): Promise<Response> {
	const context = getUploadContext(event, config);
	if (context instanceof Response) {
		return context;
	}
	const { bucket, id, userId } = context;

	if (!hasContentType(event.request, 'application/json')) {
		return json({ msg: 'expected a json body' }, 415);
	}
	let body: { contentType?: unknown; size?: unknown; kind?: unknown } | null;
	try {
		body = await event.request.json();
	} catch {
		return json({ msg: 'invalid json body' }, 400);
	}
	if (body === null || typeof body !== 'object') {
		return json({ msg: 'invalid json body' }, 400);
	}
	const { contentType, size } = body;
	const kind = resolveKind(config, body.kind);
	if (kind instanceof Response) {
		return kind;
	}
	if (typeof contentType !== 'string' || typeof size !== 'number') {
		return json({ msg: 'contentType and size are required' }, 400);
	}

	const denied = await config.requireManage(id, userId);
	if (denied) {
		return denied;
	}

	if (!isAllowedMediaType(contentType, kind)) {
		return json({ msg: 'unsupported media type' }, 415);
	}
	if (!Number.isInteger(size) || size <= 0) {
		return json({ msg: 'invalid size' }, 400);
	}
	if (size > maxUploadSize(kind)) {
		return json({ msg: 'file too large' }, 413);
	}

	const type = normalizeContentType(contentType);
	const key = `${mediaPrefix(config.scope, id)}/${uuidv4()}.${extensionFor(type)}`;
	try {
		const upload = await bucket.createMultipartUpload(key, {
			httpMetadata: { contentType: type },
			customMetadata: { size: String(size), uploader: String(userId), kind: kind ?? '' }
		});
		return json(
			{
				key,
				uploadId: upload.uploadId,
				partSize: UPLOAD_PART_SIZE,
				partCount: uploadPartCount(size)
			},
			201
		);
	} catch (error) {
		console.error('Error starting upload', error);
		return json({ msg: 'failed to start upload' }, 500);
	}
}

/** Deletes one uploaded file of the entity in the route. */
export async function deleteUploaded<Id extends MediaId>(
	event: Pick<UploadEvent, 'params' | 'locals' | 'platform' | 'url'>,
	config: MultipartScope<Id>
): Promise<Response> {
	const context = getUploadContext(event, config);
	if (context instanceof Response) {
		return context;
	}
	const { bucket, id, userId } = context;

	const key = event.url.searchParams.get('key') ?? '';
	const parsed = parseMediaKey(key);
	if (parsed?.scope !== config.scope || parsed.id !== id) {
		return json({ msg: 'invalid media key' }, 400);
	}

	return (await config.requireManage(id, userId)) ?? deleteMediaKey(bucket, key);
}

/** Aborts a chunked upload and discards its uploaded parts. */
export async function abortUpload<Id extends MediaId>(
	event: UploadEvent,
	config: MultipartScope<Id>
): Promise<Response> {
	const upload = await authorizeUpload(event, config, { needSize: false });
	if (upload instanceof Response) {
		return upload;
	}

	try {
		await upload.bucket.resumeMultipartUpload(upload.key, upload.uploadId).abort();
	} catch (error) {
		console.error('Error aborting upload', error);
		return json({ msg: 'failed to abort upload' }, 500);
	}
	return new Response(null, { status: 204 });
}

/**
 * Stores one chunk. The request body is streamed to R2 without buffering, which needs a
 * known length, so Content-Length is mandatory and must match the expected part length.
 */
export async function uploadPart<Id extends MediaId>(
	event: UploadEvent,
	config: MultipartScope<Id>
): Promise<Response> {
	const upload = await authorizeUpload(event, config, { needSize: true });
	if (upload instanceof Response) {
		return upload;
	}

	const rawPart = event.url.searchParams.get('partNumber') ?? '';
	const partNumber = /^\d{1,5}$/.test(rawPart) ? Number(rawPart) : NaN;
	if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > upload.partCount) {
		return json({ msg: 'invalid part number' }, 400);
	}

	if (!hasContentType(event.request, 'application/octet-stream')) {
		return json({ msg: 'expected application/octet-stream' }, 415);
	}

	const rawLength = event.request.headers.get('content-length') ?? '';
	if (!/^\d{1,10}$/.test(rawLength) || event.request.body === null) {
		return json({ msg: 'content-length is required' }, 411);
	}
	const expected = uploadPartLength(upload.size, partNumber);
	if (Number(rawLength) !== expected) {
		return json({ msg: 'unexpected part length' }, 400);
	}

	try {
		const multipart = upload.bucket.resumeMultipartUpload(upload.key, upload.uploadId);
		let part: R2UploadedPart;
		if (dev) {
			// The local dev proxy hands over a Node stream without a known length, which
			// uploadPart rejects, so buffer the (at most one part sized) body instead.
			const buffer = await event.request.arrayBuffer();
			if (buffer.byteLength !== expected) {
				return json({ msg: 'unexpected part length' }, 400);
			}
			part = await multipart.uploadPart(partNumber, buffer);
		} else {
			// FixedLengthStream makes R2 enforce the exact length while still streaming.
			const fixed = new FixedLengthStream(expected);
			const piped = event.request.body.pipeTo(fixed.writable);
			// A body that is shorter or longer than declared errors both sides; the upload
			// call below reports it, so only keep the pipe from becoming an unhandled rejection.
			piped.catch(() => undefined);
			part = await multipart.uploadPart(partNumber, fixed.readable);
		}
		return json({ partNumber: part.partNumber, etag: part.etag }, 200);
	} catch (error) {
		console.error('Error uploading part', error);
		return json({ msg: 'failed to upload part' }, 500);
	}
}

/**
 * Assembles the uploaded parts, then verifies the resulting object against what was
 * declared at init (stored in R2 custom metadata). Anything off is deleted.
 */
/** R2 errors for a part list or upload that will never complete (invalid part/etag, gone, too small). */
const isPermanentCompleteError = (error: unknown): boolean =>
	/InvalidPart|EntityTooSmall|NoSuchUpload|\((10011|10024|10025)\)/i.test(
		error instanceof Error ? error.message : String(error)
	);

export async function completeUpload<Id extends MediaId>(
	event: UploadEvent,
	config: MultipartScope<Id>
): Promise<Response> {
	const upload = await authorizeUpload(event, config, { needSize: true });
	if (upload instanceof Response) {
		return upload;
	}

	if (!hasContentType(event.request, 'application/json')) {
		return json({ msg: 'expected a json body' }, 415);
	}
	let body: { parts?: unknown } | null;
	try {
		body = await event.request.json();
	} catch {
		return json({ msg: 'invalid json body' }, 400);
	}

	const parts = body?.parts;
	if (!Array.isArray(parts) || parts.length !== upload.partCount) {
		return json({ msg: 'invalid parts' }, 400);
	}
	const ordered: R2UploadedPart[] = [];
	for (const [index, part] of parts.entries()) {
		const { partNumber, etag } = (part ?? {}) as { partNumber?: unknown; etag?: unknown };
		if (
			partNumber !== index + 1 ||
			typeof etag !== 'string' ||
			etag.length === 0 ||
			etag.length > 1024
		) {
			return json({ msg: 'invalid parts' }, 400);
		}
		ordered.push({ partNumber, etag });
	}

	const { bucket, key } = upload;
	try {
		await bucket.resumeMultipartUpload(key, upload.uploadId).complete(ordered);
	} catch (error) {
		// A retry after a lost response finds the upload already completed. Treat that as
		// success only if the object exists and was started by this same user.
		let existing: R2Object | null = null;
		try {
			existing = await bucket.head(key);
		} catch (headError) {
			console.error('Error checking for an already completed upload', headError);
		}
		if (existing?.customMetadata?.uploader !== String(upload.userId)) {
			console.error('Error completing upload', error);
			// Permanent errors cannot succeed on retry: tell the client to start a new upload.
			if (isPermanentCompleteError(error)) {
				return json({ msg: 'upload parts are invalid, start a new upload' }, 409);
			}
			return json({ msg: 'failed to complete upload' }, 500);
		}
	}

	// From here on the object exists in the bucket: it must be verified or removed, never left behind.
	const discard = async (): Promise<void> => {
		for (let attempt = 1; attempt <= 2; attempt++) {
			try {
				await bucket.delete(key);
				return;
			} catch (error) {
				console.error(`Error deleting unverified upload ${key} (attempt ${attempt})`, error);
			}
		}
	};
	const reject = async (status: number, msg: string) => {
		await discard();
		return json({ msg }, status);
	};

	let head: R2Object | null;
	try {
		head = await bucket.head(key);
	} catch (error) {
		console.error('Error verifying upload', error);
		await discard();
		return json({ msg: 'failed to verify upload' }, 500);
	}
	if (!head) {
		console.error(`Upload ${key} missing after completion`);
		await discard();
		return json({ msg: 'uploaded file not found' }, 404);
	}

	const meta = head.customMetadata ?? {};
	const kind = isMediaKind(meta.kind) ? meta.kind : config.defaultKind;
	if (head.size > maxUploadSize(kind)) {
		return reject(413, 'file too large');
	}
	if (meta.uploader !== String(upload.userId) || head.size !== Number(meta.size)) {
		return reject(400, 'upload does not match what was declared');
	}
	if (!isAllowedMediaType(head.httpMetadata?.contentType ?? '', kind)) {
		return reject(415, 'unsupported media type');
	}

	return json({ url: `/api/media/${key}`, key }, 201);
}
