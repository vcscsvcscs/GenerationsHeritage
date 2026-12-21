import type { components } from '$lib/api/api.gen';
import { call } from '$lib/api/call';
import { kinship } from '$lib/map/familySelection';
import { SvelteSet } from 'svelte/reactivity';

type Schemas = components['schemas'];

export type FamilyPerson = Schemas['OptimizedPersonNode'] & { id: number };
export type FamilyRelationship = Schemas['dbtypeRelationship'];

const hasId = (person: Schemas['OptimizedPersonNode']): person is FamilyPerson =>
	person.id !== undefined;

/** The family tree as last loaded or changed. Every page shows this, so none brings back old data. */
export class FamilyStore {
	people: FamilyPerson[] = $state.raw([]);
	relationships: FamilyRelationship[] = $state.raw([]);
	/** Profiles the user is admin of. */
	private managed = new SvelteSet<number>();
	/** Where the user left the tree when they switched tabs. */
	viewport: { x: number; y: number; zoom: number } | undefined;

	readonly kin = $derived(kinship(this.relationships));
	private readonly byId = $derived(new Map(this.people.map((person) => [person.id, person])));

	constructor(
		tree: Schemas['FamilyTree'],
		readonly userId: number
	) {
		this.people = (tree.people ?? []).filter(hasId);
		this.relationships = tree.relationships ?? [];
	}

	person(id: number): FamilyPerson | undefined {
		return this.byId.get(id);
	}

	manages(id: number): boolean {
		return id === this.userId || this.managed.has(id);
	}

	async loadManaged(): Promise<void> {
		const result = await call<{ managed?: { id?: number }[] }>('/api/managed_profiles');
		if (!result.ok) return;
		for (const { id } of result.data.managed ?? []) if (id !== undefined) this.managed.add(id);
	}

	add(person: FamilyPerson | null, relationships: FamilyRelationship[]): void {
		if (person) {
			this.people = [...this.people, person];
			this.managed.add(person.id); // whoever creates a profile manages it
		}
		this.relationships = [...this.relationships, ...relationships];
	}

	update(id: number, changes: Partial<FamilyPerson>): void {
		this.people = this.people.map((p) => (p.id === id ? { ...p, ...changes, id } : p));
	}

	remove(id: number): void {
		this.people = this.people.filter((person) => person.id !== id);
		this.relationships = this.relationships.filter((r) => r.StartId !== id && r.EndId !== id);
	}
}
