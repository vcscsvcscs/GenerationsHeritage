import { describe, expect, it } from 'vitest';
import {
	ACCEPT_AUDIO,
	ACCEPT_IMAGE,
	ACCEPT_VIDEO,
	MEDIA_TYPE_EXTENSIONS,
	extensionFor,
	isAllowedMediaType,
	normalizeContentType
} from './mediaTypes';

describe('mediaTypes', () => {
	it('normalizes case and parameters', () => {
		expect(normalizeContentType(' Image/PNG ; charset=x')).toBe('image/png');
	});

	it.each(Object.keys(MEDIA_TYPE_EXTENSIONS))('allows %s', (type) => {
		expect(isAllowedMediaType(type)).toBe(true);
		expect(isAllowedMediaType(type.toUpperCase())).toBe(true);
	});

	it.each([
		'image/svg+xml',
		'image/SVG+xml',
		'image/foo+xml',
		'text/html',
		'application/pdf',
		'image/',
		'image/png/extra',
		'toString',
		'__proto__',
		''
	])('rejects %s', (type) => {
		expect(isAllowedMediaType(type)).toBe(false);
	});

	it('only allows images for profile pictures', () => {
		expect(isAllowedMediaType('image/png', 'profile_picture')).toBe(true);
		expect(isAllowedMediaType('video/mp4', 'profile_picture')).toBe(false);
		expect(isAllowedMediaType('audio/mpeg', 'profile_picture')).toBe(false);
		expect(isAllowedMediaType('image/png', 'image')).toBe(true);
		expect(isAllowedMediaType('video/mp4', 'image')).toBe(false);
	});

	it('derives safe extensions that fit the media key pattern', () => {
		for (const [type, ext] of Object.entries(MEDIA_TYPE_EXTENSIONS)) {
			expect(extensionFor(type)).toBe(ext);
			expect(ext).toMatch(/^[a-z0-9]{1,8}$/);
		}
		expect(extensionFor('image/svg+xml')).toBe('bin');
	});

	it('builds accept lists from the allowlist', () => {
		expect(ACCEPT_IMAGE.split(',').every((t) => t.startsWith('image/'))).toBe(true);
		expect(ACCEPT_VIDEO).toContain('video/mp4');
		expect(ACCEPT_AUDIO).toContain('audio/mpeg');
		expect(ACCEPT_IMAGE).not.toContain('svg');
	});
});
