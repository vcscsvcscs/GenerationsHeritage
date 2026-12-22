import { beforeEach, describe, expect, it, vi } from 'vitest';

const { searchEvents } = vi.hoisted(() => ({ searchEvents: vi.fn() }));
vi.mock('./api', () => ({ searchEvents, getInvites: vi.fn() }));

import { EventStore } from './store.svelte';
import { lifeEvent, participant } from './test-events';

const event = (id: string, description: string) =>
	lifeEvent({ id, description, participants: [participant(1)] });

describe('EventStore', () => {
	let answer: (events: unknown[]) => void;
	beforeEach(() =>
		searchEvents.mockReturnValue(
			new Promise((resolve) => {
				answer = (events) => resolve({ ok: true, data: { events } });
			})
		)
	);

	it('does not let a slow answer undo newer changes', async () => {
		const store = new EventStore();
		store.set(event('edited', 'old'));
		store.set(event('deleted', 'old'));
		store.set(event('gone', 'old'));

		const loading = store.load([1]);
		store.set(event('edited', 'new'));
		store.set(event('created', 'new'));
		store.remove('deleted');
		answer([event('edited', 'old'), event('deleted', 'old'), event('other', 'old')]);
		await loading;

		// Not `all`: outside of a browser a derived value is only computed once.
		const texts = Object.fromEntries(
			[...store['events'].values()].map((e) => [e.id, e.description])
		);
		expect(texts).toEqual({ edited: 'new', created: 'new', other: 'old' });
	});
});
