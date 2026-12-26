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

	const nodes: Node[] = ids.map((id) => ({ id, position: { x: 0, y: 0 }, data: {} }));
	return new FamilyTree().getLayoutedElements(nodes, edges, SIZE, SIZE).Nodes;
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
});
