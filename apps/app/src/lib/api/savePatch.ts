/**
 * PATCHes `draft` as JSON to `url`. Returns null on success, or a human readable
 * failure description. `label` names the entity in the message (e.g. 'person', 'recipe').
 */
export async function savePatch(
	url: string,
	draft: unknown,
	label = 'person'
): Promise<string | null> {
	const response = await fetch(url, {
		method: 'PATCH',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(draft)
	});
	if (response.ok) return null;

	const details = await response.json().catch(() => null);
	return `Error saving ${label} data, status: ${response.status} ${JSON.stringify(details)}`;
}
