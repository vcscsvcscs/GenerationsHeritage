import type { Layout } from './model';
import type { Edge, Node } from '@xyflow/svelte';
import { markedLineage } from '$lib/relationship/lineage';
import { arrange, type Places } from './arrange';

/** How far apart the links of two parents reach their child, and at which heights they turn. */
const LANDING_GAP = 32;
const BEND_GAP = 20;
/** A link that would only move aside by this much goes straight down instead. */
const STRAIGHT = 12;
/** Between two generations, and how much more for each family whose links need their own height. */
const ROW_GAP = 120;
const TRACK_GAP = 36;
/** How far above people a line passes them. */
const CLEARANCE = 18;

const typeOf = (edge: Edge) => String(edge.data?.type).toLowerCase();

/**
 * Keeps the links of the parents of a child apart, as dashes drawn over another line would be lost,
 * and says where the label of each goes. `labelSide` is null when another link carries the label.
 */
function separateParentLinks(links: Edge[], x: (nodeId: string) => number): void {
	const lineages = new Set(links.map((edge) => markedLineage(edge.data)));
	const shared = links.length > 1 && lineages.size === 1 && !lineages.has(null);
	const leftToRight = [...links].sort((a, b) => x(a.source) - x(b.source));
	const child = x(links[0].target);
	// The link from further away turns below the other, so that they do not cross.
	const fromTheRight = x(leftToRight[0].source) > child;

	leftToRight.forEach((edge, index) => {
		const lane = index - (links.length - 1) / 2;
		let labelSide: 'left' | 'right' | 'middle' | null =
			lane < 0 ? 'left' : lane > 0 ? 'right' : 'middle';
		// The one drawn last is on top of the others, so it carries the common label.
		if (shared) labelSide = edge === links.at(-1) ? 'middle' : null;
		const aside = x(edge.source) - child;
		const landing = lane * LANDING_GAP;
		edge.data = {
			...edge.data,
			landing: Math.abs(aside - landing) < STRAIGHT ? aside : landing,
			bend: (fromTheRight ? lane : -lane) * BEND_GAP,
			labelSide
		};
	});
}

/** The links to the children who have the same parents. */
type FamilyLinks = { links: Edge[]; row: number; from: number; to: number; track: number };

/**
 * Gives families whose links would be drawn over each other different heights, as it would look as
 * if the children of one were those of the other. Returns how many heights each row needs above it.
 */
function assignTracks(byChild: Map<string, Edge[]>, { x, row }: Places) {
	const families = new Map<string, FamilyLinks>();
	for (const [child, links] of byChild) {
		const key = [row.get(child), ...links.map((edge) => edge.source).sort()].join(' ');
		const family = families.get(key) ?? {
			links: [],
			row: row.get(child)!,
			from: Infinity,
			to: -Infinity,
			track: 0
		};
		families.set(key, family);
		for (const edge of links) {
			const ends = [x.get(edge.source)!, x.get(child)! + Number(edge.data!.landing)];
			family.links.push(edge);
			family.from = Math.min(family.from, ...ends);
			family.to = Math.max(family.to, ...ends);
		}
	}

	const tracks = new Map<number, number[]>();
	for (const family of [...families.values()].sort((a, b) => a.from - b.from)) {
		const endOf = tracks.get(family.row) ?? [];
		tracks.set(family.row, endOf);
		const free = endOf.findIndex((end) => end + LANDING_GAP < family.from);
		family.track = free === -1 ? endOf.length : free;
		endOf[family.track] = family.to;
	}
	return {
		families: [...families.values()],
		tracks: (row: number) => Math.max(1, tracks.get(row)?.length ?? 1)
	};
}

export class FamilyTree {
	getLayoutedElements(nodes: Node[], edges: Edge[], nodeWidth: number, nodeHeight: number): Layout {
		const known = new Set(nodes.map((node) => node.id));
		const drawn = edges.filter(
			(edge) => known.has(edge.source) && known.has(edge.target) && edge.source !== edge.target
		);
		const pairs = (type: string) =>
			drawn
				.filter((edge) => typeOf(edge) === type)
				.map((edge) => [edge.source, edge.target] as const);
		const places = arrange(
			{
				people: [...known],
				parentLinks: pairs('child'),
				siblings: pairs('sibling'),
				spouses: pairs('spouse')
			},
			nodeWidth
		);
		const { x, row, siblingGroup } = places;

		const newEdges: Edge[] = [];
		const byChild = new Map<string, Edge[]>();
		const processedSpouseEdges = new Set<string>();
		for (const edge of drawn) {
			const type = typeOf(edge);
			// The same link is there from the parent to the child too.
			if (type === 'parent') continue;

			const newEdge: Edge = { ...edge, hidden: false, type: 'familyEdge' };
			if (type === 'child') {
				// From the bottom of the parent to the top of the child.
				newEdge.sourceHandle = 'child';
				newEdge.targetHandle = 'parent';
				byChild.set(edge.target, [...(byChild.get(edge.target) ?? []), newEdge]);
			} else if (type === 'spouse' || type === 'sibling') {
				if (type === 'spouse') {
					const key = [edge.source, edge.target].sort().join('-');
					if (processedSpouseEdges.has(key)) continue;
					processedSpouseEdges.add(key);
				}
				const toTheRight = x.get(edge.source)! < x.get(edge.target)!;
				newEdge.sourceHandle = toTheRight ? 'spouse-right' : 'spouse-left';
				newEdge.targetHandle = toTheRight ? 'spouse-left' : 'spouse-right';

				// A line behind someone else would look as if it was theirs.
				const [left, right] = [x.get(edge.source)!, x.get(edge.target)!].sort((a, b) => a - b);
				const passesOthers =
					row.get(edge.source) === row.get(edge.target) &&
					[...known].some(
						(id) =>
							row.get(id) === row.get(edge.source) &&
							x.get(id)! > left &&
							x.get(id)! < right &&
							(type === 'spouse' || siblingGroup.get(id) !== siblingGroup.get(edge.source))
					);
				newEdge.data = {
					...edge.data,
					detour: passesOthers ? nodeHeight / 2 + CLEARANCE : undefined
				};
			}
			newEdges.push(newEdge);
		}

		for (const links of byChild.values()) separateParentLinks(links, (id) => x.get(id)!);
		const { families, tracks } = assignTracks(byChild, places);

		// The top of each row, with more space above those which need it.
		const tops: number[] = [0];
		const gapAbove = (index: number) => ROW_GAP + (tracks(index) - 1) * TRACK_GAP;
		for (let index = 1; index <= Math.max(0, ...row.values()); index++) {
			tops.push(tops[index - 1] + nodeHeight + gapAbove(index));
		}

		for (const family of families) {
			const height = (family.track - (tracks(family.row) - 1) / 2) * TRACK_GAP;
			for (const edge of family.links) {
				const [from, to] = [row.get(edge.source)!, family.row];
				// Nobody is between neighbouring rows. A longer link turns where its way down is free.
				let turnAbove = to;
				if (to - from > 1) {
					const isFree = (place: number) =>
						![...known].some(
							(id) =>
								row.get(id)! > from &&
								row.get(id)! < to &&
								Math.abs(x.get(id)! - place) < nodeWidth / 2
						);
					const landing = x.get(edge.target)! + Number(edge.data!.landing);
					if (!isFree(x.get(edge.source)!) && isFree(landing)) turnAbove = from + 1;
				}
				const middle = (tops[from] + nodeHeight + tops[to]) / 2;
				const turn = tops[turnAbove] - gapAbove(turnAbove) / 2 + (turnAbove === to ? height : 0);
				edge.data!.bend = turn - middle + Number(edge.data!.bend);
			}
		}

		const layoutedNodes = nodes.map((node) => ({
			...node,
			type: 'personNode',
			position: { x: x.get(node.id)! - nodeWidth / 2, y: tops[row.get(node.id)!] }
		}));

		return { Nodes: layoutedNodes, Edges: newEdges };
	}
}
