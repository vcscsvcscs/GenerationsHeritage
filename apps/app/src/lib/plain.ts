/** Ignores case and accents, so that "langos" finds "Lángos". */
export const plain = (text: string | null | undefined): string =>
	(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
