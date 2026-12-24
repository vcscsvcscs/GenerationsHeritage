import type { components } from '$lib/api/api.gen';
import { call, json } from '$lib/api/call';
import { kinship } from '$lib/map/familySelection';
import { isParentChild } from '$lib/relationship/lineage';
import { SvelteSet } from 'svelte/reactivity';

type Schemas = components['schemas'];

export type FamilyPerson = Schemas['OptimizedPersonNode'] & { id: number };
export type RelationshipRequest = Schemas['RelationshipRequest'];
export type FamilyRelationship = Schemas['dbtypeRelationship'];

const hasId = (person: Schemas['OptimizedPersonNode']): person is FamilyPerson =>
	person.id !== undefined;

export type NewRelationship = {
	id1: number;
	id2: number;
	type: Schemas['RelationshipType'];
	relationship: Schemas['FamilyRelationship'];
};

/** The family tree as last loaded or changed. Every page shows this, so none brings back old data. */
export class FamilyStore {
	people: FamilyPerson[] = $state.raw([]);
	relationships: FamilyRelationship[] = $state.raw([]);
	/** Profiles the user is admin of. */
	private managed = new SvelteSet<number>();
	/** Where the user left the tree when they switched tabs. */
	viewport: { x: number; y: number; zoom: number } | undefined;

	/** Relationships that wait for someone's consent. */
	requests: RelationshipRequest[] = $state.raw([]);
	/** Changes when the tree was loaded again, and has to be drawn anew. */
	revision = $state(0);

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

	async reload(): Promise<void> {
		const result = await call<Schemas['FamilyTree']>('/api/family_tree?with_out_spouse=false');
		if (!result.ok) return;
		this.people = (result.data.people ?? []).filter(hasId);
		this.relationships = result.data.relationships ?? [];
		this.viewport = undefined;
		this.revision += 1;
	}

	async loadRequests(): Promise<number | null> {
		const result = await call<Schemas['RelationshipRequests']>('/api/relationship-requests');
		if (!result.ok) return result.status;
		this.requests = result.data.requests;
		return null;
	}

	/** Agrees to a relationship, or declines or withdraws it. Returns the http status if that fails. */
	async answerRequest(id: string, accept: boolean): Promise<number | null> {
		const result = await call(`/api/relationship-request/${id}`, {
			method: accept ? 'POST' : 'DELETE'
		});
		if (!result.ok) return result.status;
		if (accept) await this.reload();
		return null;
	}

	/** Returns the http status. 202 means that the other person has to agree first. */
	async addRelationship(relationship: NewRelationship): Promise<number> {
		const result = await call<unknown[] | object>('/api/relationship', json('POST', relationship));
		if (!result.ok) return result.status;
		if (Array.isArray(result.data)) {
			await this.reload();
			// Siblings with a login may have been asked.
			await this.loadRequests();
			return 200;
		}
		await this.loadRequests();
		return 202;
	}

	add(person: FamilyPerson | null, relationships: FamilyRelationship[]): void {
		if (person) {
			this.people = [...this.people, person];
			this.managed.add(person.id); // whoever creates a profile manages it
		}
		this.relationships = [...this.relationships, ...relationships];
	}

	/** Both directions of a parent and child link have the same one. */
	setLineage(id1: number, id2: number, lineage: Schemas['FamilyRelationship']['lineage']): void {
		this.relationships = this.relationships.map((r) =>
			isParentChild(r.Type) &&
			((r.StartId === id1 && r.EndId === id2) || (r.StartId === id2 && r.EndId === id1))
				? { ...r, Props: { ...r.Props, lineage } }
				: r
		);
	}

	update(id: number, changes: Partial<FamilyPerson>): void {
		this.people = this.people.map((p) => (p.id === id ? { ...p, ...changes, id } : p));
	}

	remove(id: number): void {
		this.people = this.people.filter((person) => person.id !== id);
		this.relationships = this.relationships.filter((r) => r.StartId !== id && r.EndId !== id);
	}
}
