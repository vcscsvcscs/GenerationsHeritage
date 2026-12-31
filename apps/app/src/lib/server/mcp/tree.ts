import { client } from '$lib/api/client';
import type { components } from '$lib/api/api.gen';
import { kinship } from '$lib/map/familySelection';
import { userHeader } from '$lib/server/proxy';
import { read } from './tool';

type Schemas = components['schemas'];
type Person = Schemas['OptimizedPersonNode'] & { id: number };
type Link = Schemas['dbtypeRelationship'];

/** How someone is related to the person the search started from. */
export type Relation = { steps: number; relation: string };

const WORDS = {
	parents: { male: 'father', female: 'mother', other: 'parent' },
	children: { male: 'son', female: 'daughter', other: 'child' },
	siblings: { male: 'brother', female: 'sister', other: 'sibling' },
	spouses: { male: 'husband', female: 'wife', other: 'spouse' }
} as const;

type Kind = keyof typeof WORDS;
const KINDS = Object.keys(WORDS) as Kind[];

/** The part of the family the user sees in the app, with ways to walk through it. */
export class Tree {
	readonly people: Map<number, Person>;
	readonly kin: ReturnType<typeof kinship>;
	private readonly links = new Map<string, Link>();

	/** Those whose profile the user manages may be too far away to be in the tree of the app. */
	constructor({ people, relationships }: Schemas['FamilyTree'], managed: Schemas['Admin'][] = []) {
		this.people = new Map(
			// The last one with an id counts, and the tree knows more.
			[...managed.filter(({ label }) => label?.includes('Person')), ...(people ?? [])]
				.filter((person): person is Person => person.id !== undefined)
				.map((person) => [person.id, person])
		);
		this.kin = kinship(relationships ?? []);
		for (const link of relationships ?? []) {
			this.links.set(`${link.Type?.toLowerCase()} ${link.StartId} ${link.EndId}`, link);
		}
	}

	/** Both directions hold the same details, but not every link is stored in both. */
	parentLink(child: number, parent: number): Link | undefined {
		return (
			this.links.get(`parent ${child} ${parent}`) ?? this.links.get(`child ${parent} ${child}`)
		);
	}

	spouseLink(a: number, b: number): Link | undefined {
		return this.links.get(`spouse ${a} ${b}`) ?? this.links.get(`spouse ${b} ${a}`);
	}

	private word(kind: Kind, from: number, to: number): string {
		const sex = this.people.get(to)?.biological_sex;
		const word = WORDS[kind][sex === 'male' || sex === 'female' ? sex : 'other'];
		const link =
			kind === 'parents'
				? this.parentLink(from, to)
				: kind === 'children'
					? this.parentLink(to, from)
					: undefined;
		const lineage = link?.Props?.lineage;
		return lineage === 'adoptive' || lineage === 'step' ? `${lineage} ${word}` : word;
	}

	/** Everyone within the steps, nearest first, with the shortest way there, such as "father's sister". */
	relationsOf(start: number, maxSteps = Infinity): Map<number, Relation> {
		const found = new Map<number, Relation>([[start, { steps: 0, relation: 'self' }]]);
		// A map keeps its order, and what is added while going through it is visited too.
		for (const [id, { steps, relation }] of found) {
			if (steps >= maxSteps) continue;
			for (const kind of KINDS) {
				for (const next of this.kin[kind].get(id) ?? []) {
					if (found.has(next) || !this.people.has(next)) continue;
					const word = this.word(kind, id, next);
					found.set(next, {
						steps: steps + 1,
						relation: steps === 0 ? word : `${relation}'s ${word}`
					});
				}
			}
		}
		return found;
	}
}

export async function loadTree(userId: number): Promise<Tree> {
	const params = { header: userHeader(userId) };
	const [tree, { managed }] = await Promise.all([
		read('The family tree', client.GET('/family-tree-with-spouses', { params })),
		read('The family tree', client.GET('/managed_profiles', { params }))
	]);
	return new Tree(tree, managed);
}
