/** Maps an openapi-fetch result to a Response: JSON body on success (none for empty), error body otherwise. */
export function toResponse(result: {
	response: { ok: boolean; status: number };
	data?: unknown;
	error?: unknown;
}): Response {
	const { response } = result;
	if (response.ok) {
		return result.data === undefined
			? new Response(null, { status: response.status })
			: new Response(JSON.stringify(result.data), { status: response.status });
	}
	return new Response(JSON.stringify(result.error), { status: response.status });
}
