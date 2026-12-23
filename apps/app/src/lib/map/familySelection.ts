import type { components } from '$lib/api/api.gen';

type Relationship = components['schemas']['dbtypeRelationship'];

export type Kinship = {
	parents: Map<number, Set<number>>;
	children: Map<number, Set<number>>;
	siblings: Map<number, Set<number>>;
	spouses: Map<number, Set<number>>;
};

function link(map: Map<number, Set<number>>, from: number, to: number): void {
	const linked = map.get(from) ?? new Set();
	linked.add(to);
	map.set(from, linked);
}

/** `Parent` points from the child to the parent, and `Child` from the parent to the child. */
export function kinship(relationships: Relationship[]): Kinship {
	const kin: Kinship = {
		parents: new Map(),
		children: new Map(),
		siblings: new Map(),
		spouses: new Map()
	};

	for (const { Type, StartId, EndId } of relationships) {
		if (StartId === undefined || EndId === undefined) continue;
		switch (Type?.toLowerCase()) {
			case 'parent':
				link(kin.parents, StartId, EndId);
				link(kin.children, EndId, StartId);
				break;
			case 'child':
				link(kin.children, StartId, EndId);
				link(kin.parents, EndId, StartId);
				break;
			case 'sibling':
				link(kin.siblings, StartId, EndId);
				link(kin.siblings, EndId, StartId);
				break;
			case 'spouse':
				link(kin.spouses, StartId, EndId);
				link(kin.spouses, EndId, StartId);
				break;
		}
	}

	// Siblings are not always linked to each other, but share a parent.
	for (const children of kin.children.values()) {
		for (const a of children) {
			for (const b of children) if (a !== b) link(kin.siblings, a, b);
		}
	}
	return kin;
}

function reachable(map: Map<number, Set<number>>, from: number): number[] {
	const found = new Set<number>();
	const queue = [from];
	for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
		for (const next of map.get(id) ?? []) {
			if (next !== from && !found.has(next)) {
				found.add(next);
				queue.push(next);
			}
		}
	}
	return [...found];
}

export type Preset = 'self' | 'close' | 'ancestors' | 'descendants';

/** The people in a group around a person. Groups of relatives do not include the person. */
export function presetIds(kin: Kinship, preset: Preset, personId: number): number[] {
	switch (preset) {
		case 'self':
			return [personId];
		case 'close':
			return [
				...new Set(
					[kin.parents, kin.children, kin.siblings, kin.spouses].flatMap((map) => [
						...(map.get(personId) ?? [])
					])
				)
			];
		case 'ancestors':
			return reachable(kin.parents, personId);
		case 'descendants':
			return reachable(kin.children, personId);
	}
}

/** Adds the group, or takes it out when all of it is already selected. */
export function toggleGroup(selected: number[], group: number[]): number[] {
	const complete = group.length > 0 && group.every((id) => selected.includes(id));
	return complete
		? selected.filter((id) => !group.includes(id))
		: [...new Set([...selected, ...group])];
}
