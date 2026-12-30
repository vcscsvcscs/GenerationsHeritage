import { describe, expect, it } from 'vitest';
import {
	changesBetween,
	draftInput,
	eventDraft,
	hasPerson,
	mediaUrls,
	mergeDraft,
	mergeMedia,
	move,
	stopDraft,
	withType
} from './model';
import { lifeEvent, participant } from './test-events';

const rome = { lat: 41.9, lng: 12.5, description: ' Rome ' };

describe('drafts', () => {
	it('survive a round trip', () => {
		const input = {
			from: '1950',
			to: null,
			type: 'travel' as const,
			importance: 'small' as const,
			description: 'Trip',
			stops: [
				{ from: null, to: null, type: 'personal' as const, importance: 'medium' as const },
				{
					from: null,
					to: null,
					type: 'holiday' as const,
					importance: 'medium' as const,
					transport: 'train' as const,
					photos: [{ url: 'station' }]
				}
			]
		};
		expect(draftInput(eventDraft(input))).toEqual(input);
	});

	it('only send what belongs to the type', () => {
		const draft = { ...eventDraft(), location: rome, stops: [stopDraft()] };
		expect(draftInput(draft).stops).toBeUndefined();
		expect(draftInput(draft).location).toEqual({ lat: 41.9, lng: 12.5, description: 'Rome' });
		expect(draftInput({ ...draft, type: 'travel' }).location).toBeUndefined();
	});

	it('leave out the transport of the first stop', () => {
		const stops = [stopDraft({ from: null, to: null, transport: 'car' })];
		expect(draftInput({ ...eventDraft(), type: 'travel', stops }).stops?.[0]).not.toHaveProperty(
			'transport'
		);
	});

	it('keep a picked place when the event becomes a travel', () => {
		const travel = withType({ ...eventDraft(), location: rome }, 'travel');
		expect(travel.stops.map((stop) => stop.location)).toEqual([rome]);
		expect(travel.location).toBeNull();
		expect(withType(travel, 'holiday').stops).toHaveLength(1);
	});
});

describe('changesBetween', () => {
	const before = { from: '1950', to: null, type: 'personal' as const, description: 'Old' };

	it('only contains what changed, with null for what was cleared', () => {
		expect(changesBetween(before, { ...before })).toEqual({});
		expect(changesBetween(before, { ...before, from: '1951' })).toEqual({ from: '1951' });
		expect(changesBetween(before, { ...before, description: undefined })).toEqual({
			description: null
		});
	});

	it('clears the stops when an event is no longer a travel', () => {
		const travel = eventDraft({ type: 'travel', stops: [{ location: rome }] });
		const after = draftInput({ ...travel, type: 'holiday' });
		expect(changesBetween(draftInput(travel), after)).toEqual({ type: 'holiday', stops: null });
	});
});

describe('hasPerson', () => {
	it('only counts people who accepted', () => {
		const event = lifeEvent({ participants: [participant(1), participant(2, 'pending')] });
		expect(hasPerson(event, 1)).toBe(true);
		expect(hasPerson(event, 2)).toBe(false);
	});
});

describe('move', () => {
	it('swaps neighbours and stays within the list', () => {
		expect(move([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
		expect(move([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
		expect(move([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
	});
});

describe('media', () => {
	const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((url) => ({ url }));

	it('keeps what both sides added and removed', () => {
		expect(mergeMedia([a, b], [b, c], [a, b, d])).toEqual([b, d, c]);
		expect(mergeMedia([a], [a], [])).toEqual([]);
		expect(mergeMedia([a], [a, c], [a, c])).toEqual([a, c]);
	});

	it('of the stops belongs to the event', () => {
		expect(mediaUrls({ photos: [a], stops: [{}, { photos: [b, c] }], audios: [d] })).toEqual([
			'a',
			'd',
			'b',
			'c'
		]);
	});

	describe('of stops, when someone else saved meanwhile', () => {
		const travel = (...stops: { url: string }[][]) => ({
			type: 'travel' as const,
			stops: stops.map((photos) => ({ photos }))
		});
		const original = draftInput(eventDraft(travel([a, b])));

		it('leaves out what they deleted and keeps what they added', () => {
			const merged = mergeDraft(original, eventDraft(travel([a, b, c])), travel([b, d]));
			expect(merged.stops.map((stop) => stop.photos)).toEqual([[b, c]]);
			expect(merged.photos).toEqual([d]);
		});

		it('does not repeat what was already saved', () => {
			const mine = eventDraft(travel([a, b, c]));
			expect(mergeDraft(original, mine, travel([a, b, c]))).toEqual(mine);
		});

		it('does not touch stops that were not changed', () => {
			const draft = { ...eventDraft(travel([a, b])), description: 'Mine' };
			const merged = mergeDraft(original, draft, travel([d]));
			expect(changesBetween(original, draftInput(merged))).toEqual({ description: 'Mine' });
		});
	});

	it('is only sent when it changed', () => {
		const before = draftInput({ ...eventDraft(), photos: [a] });
		expect(changesBetween(before, before)).toEqual({});
		expect(changesBetween(before, draftInput(eventDraft()))).toEqual({ photos: null });
	});
});
