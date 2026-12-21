import { describe, expect, it } from 'vitest';
import { toIsoDate } from './date';

describe('toIsoDate', () => {
	it('keeps the picked day at local midnight and just before the next one', () => {
		expect(toIsoDate(new Date(1950, 4, 10))).toBe('1950-05-10');
		expect(toIsoDate(new Date(1950, 4, 10, 23, 59))).toBe('1950-05-10');
	});
});
