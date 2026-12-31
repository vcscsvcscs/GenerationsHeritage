import { getContext, setContext } from 'svelte';
import type { components } from '$lib/api/api.gen';
import { call } from '$lib/api/call';
import type { LifeEvent } from '$lib/events/model';
import { EventStore } from '$lib/events/store.svelte';
import { FamilyStore } from '$lib/family/store.svelte';
import { Highlight } from '$lib/health/highlight.svelte';
import { HealthState } from '$lib/health/state.svelte';
import { RecipeStore } from '$lib/recipe/store.svelte';

type PersonProperties = components['schemas']['PersonProperties'];

/** What the pages behind the tabs share: loaded data, and the dialogs that open on top of any page. */
export class AppState {
	readonly family: FamilyStore;
	readonly events = new EventStore();
	readonly recipes = new RecipeStore();
	readonly health = new HealthState();
	readonly highlight = new Highlight();

	profile: (PersonProperties & { id: string }) | undefined = $state();
	/** Whether all of `profile` is there. Until then it must not be edited. */
	profileLoaded: boolean | 'failed' = $state(false);
	/** Whether only the base profile of `profile` may be seen. */
	profileRestricted = $state(false);
	/** The event whose details are shown. */
	private eventId: string | undefined = $state();
	/** An event being edited, or a new one if only the person is set. */
	editing: { event?: LifeEvent; personId: number } | undefined = $state.raw();
	showInvites = $state(false);

	readonly event = $derived(this.events.all.find((event) => event.id === this.eventId));

	constructor(tree: components['schemas']['FamilyTree'], userId: number) {
		this.family = new FamilyStore(tree, userId);
	}

	get userId(): number {
		return this.family.userId;
	}

	/** Shows what is known already while the rest loads. Returns the http status if that fails. */
	async openProfile(id: number, known: PersonProperties = {}): Promise<number | null> {
		this.profile = { ...known, id: String(id) };
		this.profileLoaded = false;
		this.profileRestricted = false;
		const result = await call<components['schemas']['Person']>(`/api/person/${id}`);
		// Another profile may have been opened, or this one closed, in the meantime.
		if (this.profile?.id === String(id)) {
			if (result.ok) {
				this.profile = { ...result.data.Props, id: String(id) };
				this.profileRestricted = result.data.Restricted === true;
			}
			this.profileLoaded = result.ok || 'failed';
		}
		return result.ok ? null : result.status;
	}

	openEvent(event: LifeEvent): void {
		this.events.set(event);
		this.eventId = event.id;
	}

	closeEvent(): void {
		this.eventId = undefined;
	}
}

const KEY = Symbol('app');

export const setApp = (app: AppState): AppState => setContext(KEY, app);
export const getApp = (): AppState => getContext(KEY);
