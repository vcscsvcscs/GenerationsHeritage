import { describe, expect, it } from 'vitest';
import {
	byDate,
	formatDate,
	formatPeriod,
	isReversed,
	joinDate,
	latest,
	overlaps,
	splitDate
} from './dates';

describe('partial dates', () => {
	it.each(['1950', '1950-05', '1950-05-10'])('splits and joins %s', (date) => {
		expect(joinDate(splitDate(date))).toBe(date);
	});

	it('drops what cannot be kept', () => {
		expect(joinDate({ year: '', month: '05', day: '10' })).toBeNull();
		expect(joinDate({ year: '0', month: '', day: '' })).toBeNull();
		expect(joinDate({ year: '1950', month: '', day: '10' })).toBe('1950');
		expect(joinDate({ year: '1950', month: '02', day: '31' })).toBe('1950-02-28');
		expect(joinDate({ year: '1952', month: '02', day: '31' })).toBe('1952-02-29');
		expect(joinDate({ year: '987', month: '', day: '' })).toBe('0987');
	});

	it('knows the last day a date can mean', () => {
		expect(latest('1952')).toBe('1952-12-31');
		expect(latest('1952-02')).toBe('1952-02-29');
		expect(latest('1952-02-03')).toBe('1952-02-03');
	});

	it('only calls a period reversed when it cannot be right', () => {
		expect(isReversed('1950-05-10', '1950')).toBe(false);
		expect(isReversed('1950-05', '1950-04-30')).toBe(true);
		expect(isReversed(null, '1950')).toBe(false);
	});

	it('formats what is known', () => {
		expect(formatPeriod({ from: '1950', to: '1951-05' }, 'en')).toBe('1950 – May 1951');
		expect(formatPeriod({ from: '1950-05-10', to: null }, 'en')).toBe('May 10, 1950');
		expect(formatPeriod({ from: null, to: null }, 'en')).toBeNull();
	});
});

describe('byDate', () => {
	it('puts undated events last', () => {
		const dates = [{ from: null }, { from: '1950-02' }, { to: '1949' }, { from: '1950' }];
		expect([...dates].sort(byDate)).toEqual([dates[2], dates[3], dates[1], dates[0]]);
	});
});

describe('overlaps', () => {
	it('includes events that may touch the range', () => {
		const event = { from: '1950-05', to: '1952' };
		expect(overlaps(event, '1952-06', null)).toBe(true);
		expect(overlaps(event, '1953', null)).toBe(false);
		expect(overlaps(event, null, '1950-05-01')).toBe(true);
		expect(overlaps(event, null, '1950-04')).toBe(false);
		expect(overlaps({ from: '1950', to: null }, '1950-12-31', '1951')).toBe(true);
	});
});

describe('early years', () => {
	it('are not taken for the 20th century', () => {
		expect(formatDate('0050', 'en')).toBe('50');
		expect(formatDate('0099-12-31', 'en')).toContain('99');
		expect(formatDate('0099-12-31', 'en')).not.toContain('1999');
	});
});
