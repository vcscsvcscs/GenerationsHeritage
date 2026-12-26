import type { ApiResult } from '$lib/api/call';
import type { ConditionTerm } from './api';

export type TermSearchState = {
	status: 'short' | 'searching' | 'done' | 'failed';
	terms: ConditionTerm[];
};

export const MIN_QUERY = 2;

/** Searches once typing pauses. Only the answer to the latest text is used. */
export function createTermSearch(
	search: (query: string) => Promise<ApiResult<{ terms: ConditionTerm[] }>>,
	onChange: (state: TermSearchState) => void,
	delay = 300
) {
	let latest = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function cancel(): void {
		latest += 1;
		clearTimeout(timer);
	}

	return {
		cancel,
		query(text: string): void {
			cancel();
			const query = text.trim();
			if (query.length < MIN_QUERY) {
				onChange({ status: 'short', terms: [] });
				return;
			}

			const asked = latest;
			onChange({ status: 'searching', terms: [] });
			timer = setTimeout(async () => {
				const result = await search(query);
				if (asked !== latest) return;
				onChange(
					result.ok ? { status: 'done', terms: result.data.terms } : { status: 'failed', terms: [] }
				);
			}, delay);
		}
	};
}
