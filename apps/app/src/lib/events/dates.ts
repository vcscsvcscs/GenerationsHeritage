/** A date known to the year, month or day: `1950`, `1950-05` or `1950-05-10`. */
export type PartialDate = string;

export type DateParts = { year: string; month: string; day: string };

export function splitDate(date: PartialDate | null | undefined): DateParts {
	const [year = '', month = '', day = ''] = (date ?? '').split('-');
	return { year, month, day };
}

/** Unlike Date.UTC this does not turn the year 50 into 1950. */
function utc(year: number, monthIndex: number, day: number): Date {
	const date = new Date(0);
	date.setUTCFullYear(year, monthIndex, day);
	return date;
}

export const daysInMonth = (year: string, month: string): number =>
	utc(Number(year) || 2000, Number(month), 0).getUTCDate();

export const isYear = (text: string): boolean => /^\d{1,4}$/.test(text) && Number(text) > 0;

/** Joins the parts, dropping what cannot be kept: no month without a year, no 31st of April. */
export function joinDate({ year, month, day }: DateParts): PartialDate | null {
	if (!isYear(year)) return null;
	const fullYear = year.padStart(4, '0');
	if (!month) return fullYear;
	if (!day) return `${fullYear}-${month}`;
	const lastDay = daysInMonth(fullYear, month);
	return `${fullYear}-${month}-${String(Math.min(Number(day), lastDay)).padStart(2, '0')}`;
}

/** The first day the date can mean, for comparing. */
export const earliest = (date: PartialDate): string => (date + '-01-01').slice(0, 10);

/** The last day the date can mean, for comparing. */
export function latest(date: PartialDate): string {
	const { year, month, day } = splitDate(date);
	if (!month) return `${year}-12-31`;
	return day ? date : `${date}-${daysInMonth(year, month)}`;
}

export const isReversed = (from: PartialDate | null, to: PartialDate | null): boolean =>
	from !== null && to !== null && earliest(from) > latest(to);

export function formatDate(date: PartialDate, locale: string): string {
	const { year, month, day } = splitDate(date);
	return new Intl.DateTimeFormat(locale, {
		year: 'numeric',
		month: month ? 'long' : undefined,
		day: day ? 'numeric' : undefined,
		timeZone: 'UTC'
	}).format(utc(Number(year), Number(month || 1) - 1, Number(day || 1)));
}

type Dated = { from?: PartialDate | null; to?: PartialDate | null };

/** "1950 – May 1951", or null when nothing is known. */
export function formatPeriod({ from, to }: Dated, locale: string): string | null {
	if (from && to && from !== to) return `${formatDate(from, locale)} – ${formatDate(to, locale)}`;
	if (from) return formatDate(from, locale);
	return to ? `– ${formatDate(to, locale)}` : null;
}

/** Oldest first, undated last. */
export function byDate(a: Dated, b: Dated): number {
	const [x, y] = [a, b].map(({ from, to }) => from ?? to);
	if (!x || !y) return x ? -1 : y ? 1 : 0;
	return earliest(x).localeCompare(earliest(y));
}

/** Whether the event may have taken place between the dates. */
export function overlaps(
	{ from, to }: Dated,
	rangeFrom: PartialDate | null,
	rangeTo: PartialDate | null
): boolean {
	const start = from ?? to;
	const end = to ?? from;
	if (!start || !end) return true;
	return (
		(rangeFrom === null || latest(end) >= earliest(rangeFrom)) &&
		(rangeTo === null || earliest(start) <= latest(rangeTo))
	);
}
