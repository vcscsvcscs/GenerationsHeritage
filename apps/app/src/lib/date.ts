/** The calendar day of a local date. `toISOString` would give the previous day east of Greenwich. */
export function toIsoDate(date: Date): string {
	const pad = (value: number, length = 2) => String(value).padStart(length, '0');
	return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
