import { describe, expect, it } from 'vitest';
import {
	MAX_PROFILE_PICTURE_SIZE,
	MAX_UPLOAD_SIZE,
	UPLOAD_PART_SIZE,
	maxUploadSize,
	uploadPartCount,
	uploadPartLength
} from './mediaLimits';

const MB = 1024 * 1024;

describe('mediaLimits', () => {
	it('uses valid R2 part sizes', () => {
		expect(UPLOAD_PART_SIZE).toBeGreaterThanOrEqual(5 * MB);
		expect(UPLOAD_PART_SIZE).toBeLessThan(100 * 1000 * 1000);
	});

	it('handles a file smaller than one part', () => {
		expect(uploadPartCount(1)).toBe(1);
		expect(uploadPartLength(1, 1)).toBe(1);
		expect(uploadPartCount(UPLOAD_PART_SIZE - 1)).toBe(1);
		expect(uploadPartLength(UPLOAD_PART_SIZE - 1, 1)).toBe(UPLOAD_PART_SIZE - 1);
	});

	it('handles an exact multiple of the part size', () => {
		const size = 2 * UPLOAD_PART_SIZE;
		expect(uploadPartCount(size)).toBe(2);
		expect(uploadPartLength(size, 1)).toBe(UPLOAD_PART_SIZE);
		expect(uploadPartLength(size, 2)).toBe(UPLOAD_PART_SIZE);
	});

	it('handles a short final part', () => {
		const size = UPLOAD_PART_SIZE + 7;
		expect(uploadPartCount(size)).toBe(2);
		expect(uploadPartLength(size, 1)).toBe(UPLOAD_PART_SIZE);
		expect(uploadPartLength(size, 2)).toBe(7);
	});

	it('splits exactly 300 MB into parts that add up', () => {
		const count = uploadPartCount(MAX_UPLOAD_SIZE);
		expect(count).toBe(30);
		const total = Array.from({ length: count }, (_, i) =>
			uploadPartLength(MAX_UPLOAD_SIZE, i + 1)
		).reduce((a, b) => a + b, 0);
		expect(total).toBe(MAX_UPLOAD_SIZE);
	});

	it('yields one extra part for a file over the limit', () => {
		expect(uploadPartCount(MAX_UPLOAD_SIZE + 1)).toBe(31);
		expect(uploadPartLength(MAX_UPLOAD_SIZE + 1, 31)).toBe(1);
	});

	it('limits profile pictures to 25 MB', () => {
		expect(maxUploadSize('profile_picture')).toBe(MAX_PROFILE_PICTURE_SIZE);
		expect(MAX_PROFILE_PICTURE_SIZE).toBe(25 * MB);
		expect(maxUploadSize('image')).toBe(MAX_PROFILE_PICTURE_SIZE);
		expect(maxUploadSize(undefined)).toBe(MAX_UPLOAD_SIZE);
		expect(maxUploadSize(null)).toBe(MAX_UPLOAD_SIZE);
	});
});
