import type { components } from '$lib/api/api.gen';

/**
 * Whom the tree points out for one condition. Health data: it is only kept in memory, with the
 * rest of what the logged in pages share, never in the url or the browser's storage.
 */
export class Highlight {
	current: { term: components['schemas']['ConditionTerm']; people: Set<number> } | undefined =
		$state.raw();
	/** Set when the tree still has to move to the people. */
	unseen = false;

	show({ term, entries }: components['schemas']['FamilyHealthGroup']): void {
		this.unseen = true;
		this.current = { term, people: new Set(entries.map((entry) => entry.person.id)) };
	}

	clear(): void {
		this.current = undefined;
		this.unseen = false;
	}

	/** How a person of the tree is drawn. */
	of(personId: number): 'marked' | 'dimmed' | undefined {
		if (!this.current) return undefined;
		return this.current.people.has(personId) ? 'marked' : 'dimmed';
	}
}
