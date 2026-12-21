import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { getInvites, searchEvents } from './api';
import { byDate } from './dates';
import { hasPerson, type Invite, type LifeEvent } from './model';

/** The life events loaded so far, shared by the profile and the map. */
export class EventStore {
	private events = new SvelteMap<string, LifeEvent>();
	private loaded = new SvelteSet<number>();
	invites: Invite[] = $state.raw([]);
	loading = $state(0);
	/** Http status of the last load if it failed. */
	failure: number | null = $state(null);

	readonly all = $derived([...this.events.values()].sort(byDate));

	of(personId: number): LifeEvent[] {
		return this.all.filter((event) => hasPerson(event, personId));
	}

	/** Loads the events of people that were not loaded before, or of all of them with `reload`. */
	async load(personIds: number[], reload = false): Promise<void> {
		const wanted = reload ? personIds : personIds.filter((id) => !this.loaded.has(id));
		if (wanted.length === 0) return;

		wanted.forEach((id) => this.loaded.add(id));
		this.loading += 1;
		const result = await searchEvents(wanted);
		this.loading -= 1;
		if (!result.ok) {
			wanted.forEach((id) => this.loaded.delete(id));
			this.failure = result.status;
			return;
		}

		this.failure = null;
		const found = new Set(result.data.events.map((event) => event.id));
		for (const event of this.all) {
			if (!found.has(event.id) && wanted.some((id) => hasPerson(event, id))) {
				this.events.delete(event.id);
			}
		}
		result.data.events.forEach((event) => this.set(event));
	}

	set(event: LifeEvent): void {
		this.events.set(event.id, event);
	}

	remove(id: string): void {
		this.events.delete(id);
	}

	async loadInvites(): Promise<number | null> {
		const result = await getInvites();
		if (!result.ok) return result.status;
		this.invites = result.data.invites;
		return null;
	}
}
