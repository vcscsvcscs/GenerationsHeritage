import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { getInvites, searchEvents } from './api';
import { byDate } from './dates';
import { hasPerson, type Invite, type LifeEvent } from './model';

/** The life events loaded so far, shared by the profile and the map. */
export class EventStore {
	private events = new SvelteMap<string, LifeEvent>();
	private loaded = new SvelteSet<number>();
	/** When each event last changed here, so that an answer that was on its way cannot undo it. */
	private changed = new Map<string, number>();
	private clock = 0;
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
		const asked = this.clock;
		const isNewer = (id: string) => (this.changed.get(id) ?? 0) > asked;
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
			if (!found.has(event.id) && !isNewer(event.id) && wanted.some((id) => hasPerson(event, id))) {
				this.remove(event.id);
			}
		}
		result.data.events.filter((event) => !isNewer(event.id)).forEach((event) => this.set(event));
	}

	set(event: LifeEvent): void {
		this.changed.set(event.id, ++this.clock);
		this.events.set(event.id, event);
	}

	remove(id: string): void {
		this.changed.set(id, ++this.clock);
		this.events.delete(id);
	}

	async loadInvites(): Promise<number | null> {
		const result = await getInvites();
		if (!result.ok) return result.status;
		this.invites = result.data.invites;
		return null;
	}
}
