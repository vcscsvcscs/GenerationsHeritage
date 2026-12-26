import { describe, expect, it } from 'vitest';
import { markedLineage } from '$lib/relationship/lineage';
import { FamilyTree } from './layout';
import { parseFamilyTree } from './parse_family_tree';

const edge = (id: number, Type: string, StartId: number, EndId: number, Props = {}) => ({
	ElementId: String(id),
	Type,
	StartId,
	StartElementId: String(StartId),
	EndId,
	EndElementId: String(EndId),
	Props
});

describe('lineage in the tree', () => {
	const parsed = parseFamilyTree({
		people: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }],
		relationships: [
			edge(1, 'Child', 1, 2, { lineage: 'adoptive' }),
			edge(2, 'Child', 1, 3, { lineage: 'step' }),
			edge(3, 'Child', 1, 4),
			edge(4, 'Child', 1, 5, { restricted: true }),
			edge(5, 'Sibling', 2, 3, { lineage: 'adoptive' })
		]
	});

	it('marks only adoptive and step links between parent and child', () => {
		expect(parsed.Edges.map((e) => markedLineage(e.data))).toEqual([
			'adoptive',
			'step',
			null,
			null,
			null
		]);
	});

	it('treats birth and unknown as ordinary links', () => {
		expect(markedLineage({ type: 'child', lineage: 'biological' })).toBeNull();
		expect(markedLineage({ type: 'Parent', lineage: 'unknown' })).toBeNull();
		expect(markedLineage({ type: 'Parent', lineage: 'step' })).toBe('step');
	});

	it('keeps the lineage through the layout', () => {
		const layout = new FamilyTree().getLayoutedElements(parsed.Nodes, parsed.Edges, 160, 160);

		expect(layout.Edges.find((e) => e.target === 'person2')?.data?.lineage).toBe('adoptive');
	});
});

describe('links of two parents', () => {
	const layout = (lineages: (string | undefined)[]) => {
		const parsed = parseFamilyTree({
			people: [{ id: 1 }, { id: 2 }, { id: 3 }],
			relationships: lineages.map((lineage, i) => edge(i, 'Child', i + 1, 3, { lineage }))
		});
		return new FamilyTree()
			.getLayoutedElements(parsed.Nodes, parsed.Edges, 160, 160)
			.Edges.map((e) => e.data!);
	};

	it('reach the child side by side', () => {
		const [first, second] = layout(['adoptive', undefined]);

		expect(Math.abs(Number(first.landing) - Number(second.landing))).toBe(32);
		expect(first.bend).not.toBe(second.bend);
		expect([first.labelSide, second.labelSide].sort()).toEqual(['left', 'right']);
	});

	it('share one label when the lineage is the same', () => {
		expect(layout(['adoptive', 'adoptive']).map((d) => d.labelSide)).toEqual([null, 'middle']);
		expect(layout(['adoptive', 'step']).map((d) => d.labelSide)).not.toContain(null);
	});

	it('leaves the link of a single parent where it was', () => {
		expect(layout(['step'])[0]).toMatchObject({ landing: 0, labelSide: 'middle' });
	});
});
