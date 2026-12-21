import { deleteUnreferencedMedia, type MediaTarget } from './uploadMedia';

export type MediaSession = {
	/** Remember a url uploaded during this edit session. */
	trackUpload(url: string): void;
	/** Remember a url that was replaced or removed by the user. */
	markRemoved(url: string): void;
	/**
	 * After a successful save: delete removed urls and uploads that are no longer
	 * referenced, then reset the session.
	 */
	commit(referenced: Iterable<string | null | undefined>): Promise<void>;
	/** After cancel/close without saving: delete everything uploaded in this session. */
	discard(): Promise<void>;
};

export function createMediaSession(
	target: MediaTarget | (() => MediaTarget | undefined)
): MediaSession {
	const uploaded = new Set<string>();
	const removed = new Set<string>();
	const resolve = () => (typeof target === 'function' ? target() : target);

	function reset() {
		uploaded.clear();
		removed.clear();
	}

	return {
		trackUpload: (url) => void uploaded.add(url),
		markRemoved: (url) => void removed.add(url),
		async commit(referenced) {
			const urls = [...uploaded, ...removed];
			const resolved = resolve();
			reset();
			if (resolved) await deleteUnreferencedMedia(resolved, urls, referenced);
		},
		async discard() {
			// Removed urls are still referenced by the stored entity, so only uploads go.
			const urls = [...uploaded];
			const resolved = resolve();
			reset();
			if (resolved) await deleteUnreferencedMedia(resolved, urls, []);
		}
	};
}
