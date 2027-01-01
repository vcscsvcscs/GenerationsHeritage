import type { Edge, Node } from '@xyflow/svelte';
import { describe, expect, it } from 'vitest';
import { FamilyTree } from './layout';

const SIZE = 160;

const link = (source: string, target: string, type: string): Edge => ({
	id: `${source} ${target} ${type}`,
	source,
	target,
	data: { type }
});

const people = (ids: string[]): Node[] =>
	ids.map((id) => ({ id, position: { x: 0, y: 0 }, data: {} }));

/** Two parents and their children, who are all siblings of each other. */
function family(children: number, spouses: boolean, grandchildren: boolean) {
	const ids = ['mother', 'father'];
	const edges = [link('mother', 'father', 'spouse')];
	for (let i = 0; i < children; i++) {
		const child = `child${i}`;
		ids.push(child);
		edges.push(link('mother', child, 'child'), link('father', child, 'child'));
		for (let j = 0; j < i; j++) edges.push(link(`child${j}`, child, 'sibling'));
		if (spouses) {
			ids.push(`spouse${i}`);
			edges.push(link(child, `spouse${i}`, 'spouse'));
		}
		if (grandchildren) {
			ids.push(`grandchild${i}`);
			edges.push(link(child, `grandchild${i}`, 'child'));
		}
	}

	return new FamilyTree().getLayoutedElements(people(ids), edges, SIZE, SIZE).Nodes;
}

/** The links from parents to children which cross each other. */
function crossings(edges: Edge[], at: Map<string, { x: number; y: number }>) {
	const links = edges.filter((edge) => edge.data?.type === 'child');
	return links.flatMap((a, i) =>
		links
			.slice(i + 1)
			.filter((b) => {
				const [from, to] = [at.get(a.source)!, at.get(a.target)!];
				const [otherFrom, otherTo] = [at.get(b.source)!, at.get(b.target)!];
				return from.y === otherFrom.y && (from.x - otherFrom.x) * (to.x - otherTo.x) < 0;
			})
			.map((b) => `${a.id} over ${b.id}`)
	);
}

const overlapping = (nodes: Node[]) =>
	nodes.flatMap((a, i) =>
		nodes
			.slice(i + 1)
			.filter(
				(b) =>
					Math.abs(a.position.x - b.position.x) < SIZE &&
					Math.abs(a.position.y - b.position.y) < SIZE
			)
			.map((b) => `${a.id} on ${b.id}`)
	);

describe('FamilyTree', () => {
	it.each([
		['alone', false, false],
		['with spouses', true, false],
		['with children', false, true],
		['with spouses and children', true, true]
	])('draws nobody on top of another, 1 to 20 siblings %s', (_name, spouses, grandchildren) => {
		for (let children = 1; children <= 20; children++) {
			expect(overlapping(family(children, spouses, grandchildren)), `${children}`).toEqual([]);
		}
	});

	describe('with the families of two parents', () => {
		/** Two families, joined by wife and husband. Only they and marriedSon are married on record. */
		const siblings = [
			['fatherBrother', 'herFather', 'fatherSister'],
			['motherBrother', 'herMother', 'motherSister'],
			['herBrother', 'wife'],
			['son', 'daughter', 'marriedSon']
		];
		const parents: Record<string, string[]> = {
			herFather: ['herBrother', 'wife'],
			herMother: ['wife'],
			greatGrandfather: ['hisMother'],
			greatGrandmother: ['hisMother'],
			hisFather: ['husband'],
			hisMother: ['husband'],
			herBrother: ['niece'],
			wife: ['marriedSon'],
			husband: ['son', 'daughter', 'marriedSon']
		};
		const edges = [
			...Object.entries(parents).flatMap(([parent, children]) =>
				children.map((child) => link(parent, child, 'child'))
			),
			...siblings.flatMap((group) =>
				group.flatMap((a, i) => group.slice(i + 1).map((b) => link(a, b, 'sibling')))
			),
			link('wife', 'husband', 'spouse'),
			link('marriedSon', 'daughterInLaw', 'spouse')
		];
		const ids = [...new Set(edges.flatMap((edge) => [edge.source, edge.target]))];

		/** The server returns people in any order, which must not matter. */
		const orders = [ids, [...ids].reverse(), [...ids].sort(), [...ids].sort().reverse()];

		it.each(orders.map((order, i) => [i, order] as const))(
			'keeps the branches apart, order %i',
			(_i, order) => {
				const sorted = order === ids ? edges : [...edges].reverse();
				const { Nodes } = new FamilyTree().getLayoutedElements(people(order), sorted, SIZE, SIZE);
				const at = new Map(Nodes.map((node) => [node.id, node.position]));
				const rows = new Map<number, string[]>();
				for (const node of [...Nodes].sort((a, b) => a.position.x - b.position.x)) {
					rows.set(node.position.y, [...(rows.get(node.position.y) ?? []), node.id]);
				}
				const generations = [...rows.entries()].sort(([a], [b]) => a - b).map(([, row]) => row);

				expect(generations.map((row) => [...row].sort())).toEqual([
					['greatGrandfather', 'greatGrandmother'],
					[
						'fatherBrother',
						'fatherSister',
						'herFather',
						'herMother',
						'hisFather',
						'hisMother',
						'motherBrother',
						'motherSister'
					],
					['herBrother', 'husband', 'wife'],
					['daughter', 'daughterInLaw', 'marriedSon', 'niece', 'son']
				]);
				for (const group of siblings) {
					const row = generations.find((row) => row.includes(group[0]))!;
					const places = group.map((id) => row.indexOf(id));
					expect(Math.max(...places) - Math.min(...places), group.join()).toBe(group.length - 1);
				}
				expect(crossings(edges, at)).toEqual([]);
				expect(overlapping(Nodes)).toEqual([]);
			}
		);
	});

	describe('in special cases', () => {
		const layout = (edges: Edge[], alone: string[] = []) => {
			const ids = new Set([...edges.flatMap((edge) => [edge.source, edge.target]), ...alone]);
			const result = new FamilyTree().getLayoutedElements(people([...ids]), edges, SIZE, SIZE);
			const at = Object.fromEntries(result.Nodes.map((node) => [node.id, node.position]));
			const data = Object.fromEntries(result.Edges.map((edge) => [edge.id, edge.data]));
			expect(overlapping(result.Nodes)).toEqual([]);
			return { at, data };
		};

		it('puts everyone below their parents when an uncle marries his niece', () => {
			const { at } = layout([
				link('uncle', 'father', 'sibling'),
				link('father', 'niece', 'child'),
				link('uncle', 'niece', 'spouse'),
				link('uncle', 'child', 'child'),
				link('niece', 'child', 'child')
			]);
			expect(at.uncle.y).toBe(at.father.y);
			expect(at.niece.y).toBeGreaterThan(at.father.y);
			expect(at.child.y).toBeGreaterThan(at.niece.y);
		});

		it('does not hang when someone is their own ancestor', () => {
			layout([link('a', 'b', 'child'), link('b', 'a', 'child'), link('a', 'a', 'child')]);
		});

		it('places people without relatives', () => {
			const { at } = layout([link('a', 'b', 'spouse')], ['alone']);
			expect(at.alone).toBeDefined();
		});

		it('leads the line between siblings around the partners between them', () => {
			const siblings = ['a', 'b', 'c'];
			const { at, data } = layout([
				link('a', 'b', 'sibling'),
				link('a', 'c', 'sibling'),
				link('b', 'c', 'sibling'),
				...siblings.map((id) => link(id, `partner of ${id}`, 'spouse'))
			]);
			for (const id of siblings) {
				expect(Math.abs(at[id].x - at[`partner of ${id}`].x)).toBeLessThan(2 * SIZE);
				expect(data[`${id} partner of ${id} spouse`]?.detour).toBeUndefined();
			}
			for (const [a, b] of ['ab', 'ac', 'bc']) {
				const [left, right] = [at[a].x, at[b].x].sort((x, y) => x - y);
				const between = siblings.some(
					(id) => at[`partner of ${id}`].x > left && at[`partner of ${id}`].x < right
				);
				expect(data[`${a} ${b} sibling`]?.detour !== undefined).toBe(between);
			}
		});

		it('draws the links of two families at different heights if they would overlap', () => {
			const { data } = layout([
				link('mother', 'a', 'child'),
				link('father', 'a', 'child'),
				link('father', 'b', 'child'),
				link('father', 'c', 'child')
			]);
			expect(data['father b child']?.bend).toBe(data['father c child']?.bend);
			expect(data['father b child']?.bend).not.toBe(data['father a child']?.bend);
		});
	});
});
