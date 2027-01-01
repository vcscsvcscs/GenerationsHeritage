import dagre from '@dagrejs/dagre';

/** Between partners, and between everyone else. */
const PARTNER_GAP = 40;
const GAP = 80;

/** Two links that cross are harder to read than someone who stands between siblings. */
const CROSSING_COST = 3;
/** How far someone is moved at once to find a better order, which bounds the time it takes. */
const REACH = 5;
/** From how many people the search for the best order starts. */
const WALKS = 24;

type Pair = readonly [string, string];

/** Who belongs together. Everyone mentioned in a link must be in `people`. */
export type Kinship = {
	people: string[];
	/** From the parent to the child. */
	parentLinks: Pair[];
	siblings: Pair[];
	spouses: Pair[];
};

export type Places = {
	/** The middle of each person. */
	x: Map<string, number>;
	/** The generation, from 0 for the oldest. */
	row: Map<string, number>;
	/** The same value for everyone who is a sibling of each other, also if only through others. */
	siblingGroup: Map<string, string>;
};

/** Partners, who stand next to each other. */
type Block = string[];

class Groups {
	private readonly groupOf = new Map<string, string>();
	private readonly membersOf = new Map<string, string[]>();

	constructor(people: string[]) {
		for (const person of people) {
			this.groupOf.set(person, person);
			this.membersOf.set(person, [person]);
		}
	}

	of(person: string): string {
		return this.groupOf.get(person)!;
	}

	members(group: string): string[] {
		return this.membersOf.get(group)!;
	}

	all(): string[][] {
		return [...this.membersOf.values()];
	}

	join(a: string, b: string): void {
		const [kept, dissolved] = [this.of(a), this.of(b)];
		if (kept === dissolved) return;
		for (const member of this.members(dissolved)) {
			this.groupOf.set(member, kept);
			this.members(kept).push(member);
		}
		this.membersOf.delete(dissolved);
	}
}

function collect(pairs: Iterable<Pair>): Map<string, string[]> {
	const collected = new Map<string, string[]>();
	for (const [key, value] of pairs) {
		const values = collected.get(key);
		if (values) values.push(value);
		else collected.set(key, [value]);
	}
	return collected;
}

const reversed = (pairs: Pair[]): Pair[] => pairs.map(([a, b]) => [b, a] as const);

const pairsOf = (list: string[]): Pair[] =>
	list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b] as const));

/** Each one with the next, which is enough to join all of them. */
const chained = (lists: Iterable<string[]>): Pair[] =>
	[...lists].flatMap((list) => list.slice(1).map((item, i) => [list[i], item] as const));

/**
 * The generation of everyone who is connected. Siblings, partners and the parents of the same child
 * share one, unless one of them descends from the other, like when an uncle marries his niece.
 */
function generations(
	{ people, parentLinks, siblings, spouses }: Kinship,
	coParents: Pair[]
): Map<string, number> {
	const groups = new Groups(people);
	const childrenOf = collect(parentLinks);

	const descends = (from: string, to: string): boolean => {
		const seen = new Set([from]);
		const open = [from];
		for (let group = open.pop(); group !== undefined; group = open.pop()) {
			for (const member of groups.members(group)) {
				for (const child of childrenOf.get(member) ?? []) {
					const next = groups.of(child);
					if (next === to) return true;
					if (!seen.has(next)) {
						seen.add(next);
						open.push(next);
					}
				}
			}
		}
		return false;
	};

	for (const [a, b] of [...siblings, ...coParents, ...spouses]) {
		const [groupA, groupB] = [groups.of(a), groups.of(b)];
		if (groupA === groupB || descends(groupA, groupB) || descends(groupB, groupA)) continue;
		groups.join(a, b);
	}

	// Dagre finds the generations which make the links the shortest.
	const graph = new dagre.graphlib.Graph();
	graph.setGraph({ ranksep: 1 });
	for (const person of people) graph.setNode(groups.of(person), { width: 1, height: 0 });
	for (const [parent, child] of parentLinks) {
		if (groups.of(parent) !== groups.of(child)) {
			graph.setEdge(groups.of(parent), groups.of(child), {});
		}
	}
	dagre.layout(graph);

	const heights = new Map(
		people.map((person) => [person, Math.round(graph.node(groups.of(person)).y)])
	);
	const top = Math.min(...heights.values());
	return new Map([...heights].map(([person, height]) => [person, height - top]));
}

/** Partners in the order in which they stand, so that everyone is next to theirs if possible. */
function lineUp(partners: string[], partnersOf: Map<string, string[]>): Block {
	const count = (person: string) => partnersOf.get(person)?.length ?? 0;
	const line: Block = [];
	const visit = (person: string) => {
		if (line.includes(person)) return;
		line.push(person);
		[...(partnersOf.get(person) ?? [])].sort((a, b) => count(a) - count(b)).forEach(visit);
	};
	visit(partners.reduce((a, b) => (count(b) < count(a) ? b : a)));
	return line;
}

/** How many pairs of links cross, each given as the place of its upper end * `places` + the lower. */
function countCrossings(links: Float64Array, places: number): number {
	links.sort();
	// A Fenwick tree of the lower ends so far.
	const tree = new Uint32Array(places + 1);
	let crossings = 0;
	links.forEach((link, before) => {
		const lower = link % places;
		let notCrossed = 0;
		for (let i = lower + 1; i > 0; i -= i & -i) notCrossed += tree[i];
		crossings += before - notCrossed;
		for (let i = lower + 1; i <= places; i += i & -i) tree[i]++;
	});
	return crossings;
}

/**
 * An order found by walking from relative to relative: the family of whoever stands on the left is
 * put to the left of them, and that of whoever stands on the right to the right.
 */
function walkFrom(
	start: Block,
	blockOf: Map<string, Block>,
	row: Map<string, number>,
	parentsOf: Map<string, string[]>,
	childrenOf: Map<string, string[]>,
	siblingsOf: Map<string, string[]>
): Block[][] {
	const rows: Block[][] = [];
	const visited = new Set<Block>();

	const visit = (person: string) => {
		const block = blockOf.get(person)!;
		if (visited.has(block)) return;
		visited.add(block);
		const line = block.at(-1) === person ? block.toReversed() : block;
		const half = Math.ceil(line.length / 2);

		const visitFamily = (member: string) => {
			parentsOf.get(member)?.forEach(visit);
			siblingsOf.get(member)?.forEach(visit);
		};
		line.slice(0, half).forEach(visitFamily);
		(rows[row.get(person)!] ??= []).push(line);
		// The parents of their partners come last, so that they are not between the children.
		line
			.flatMap((member) => childrenOf.get(member) ?? [])
			.sort((a, b) => blockOf.get(a)!.length - blockOf.get(b)!.length)
			.forEach(visit);
		line.slice(half).forEach(visitFamily);
	};
	visit(start[0]);
	return Array.from(rows, (blocks) => blocks ?? []);
}

/** Moves and turns the blocks for as long as it makes the tree easier to read. */
function bestOrder(
	starts: Block[][][],
	row: Map<string, number>,
	parentLinks: Pair[],
	siblingGroup: Map<string, string>
): Block[][] {
	const place = new Map<string, number>();
	const settle = (blocks: Block[]) => {
		blocks.flat().forEach((person, i) => place.set(person, i));
	};
	let rows = starts[0];

	/** By the generation of the children. Longer links are drawn around the others anyway. */
	const linksTo: Pair[][] = rows.map(() => []);
	for (const link of parentLinks) {
		const to = row.get(link[1])!;
		if (to - row.get(link[0])! === 1) linksTo[to].push(link);
	}
	/** Two parents of the same two children always have links that cross. */
	const unavoidable = linksTo.map((links) => {
		const shared = new Map<string, number>();
		for (const parents of collect(reversed(links)).values()) {
			for (const [a, b] of pairsOf([...parents].sort())) {
				shared.set(`${a} ${b}`, (shared.get(`${a} ${b}`) ?? 0) + 1);
			}
		}
		return [...shared.values()].reduce((sum, count) => sum + (count * (count - 1)) / 2, 0);
	});
	const sizes = rows.map((blocks) => blocks.flat().length);
	const crossingsAbove = (index: number) => {
		if (index === 0 || index >= rows.length) return 0;
		const links = Float64Array.from(
			linksTo[index],
			([parent, child]) => place.get(parent)! * sizes[index] + place.get(child)!
		);
		return countCrossings(links, sizes[index]);
	};

	/** How often siblings are interrupted by others, and a little for how many those are. */
	const interruptions = (blocks: Block[]) => {
		const spans = new Map<string, { first: number; last: number; size: number }>();
		let cost = 0;
		blocks.flat().forEach((person, i) => {
			const span = spans.get(siblingGroup.get(person)!);
			if (span) {
				if (span.last < i - 1) cost++;
				span.last = i;
				span.size++;
			} else spans.set(siblingGroup.get(person)!, { first: i, last: i, size: 1 });
		});
		for (const { first, last, size } of spans.values()) cost += (last - first + 1 - size) / 1000;
		return cost;
	};

	const costOf = (index: number, blocks: Block[]) => {
		settle(blocks);
		return (
			CROSSING_COST * (crossingsAbove(index) + crossingsAbove(index + 1)) + interruptions(blocks)
		);
	};

	const costOfAll = (order: Block[][]) => {
		order.forEach(settle);
		return order.reduce(
			(sum, blocks, index) => sum + CROSSING_COST * crossingsAbove(index) + interruptions(blocks),
			0
		);
	};
	const costs = starts.map(costOfAll);
	rows = starts[costs.indexOf(Math.min(...costs))];
	rows.forEach(settle);

	/** The row with one block somewhere else or turned around. */
	function* withBlockMoved(blocks: Block[], block: Block): Generator<Block[]> {
		const from = blocks.indexOf(block);
		const others = blocks.toSpliced(from, 1);
		const last = Math.min(others.length, from + REACH);
		for (let to = Math.max(0, from - REACH); to <= last; to++) {
			yield others.toSpliced(to, 0, block);
			if (block.length > 1) yield others.toSpliced(to, 0, block.toReversed());
		}
	}

	/** The row with the siblings of someone in the block gathered on one side of it. */
	function* withSiblingsGathered(blocks: Block[], block: Block): Generator<Block[]> {
		for (const group of new Set(block.map((person) => siblingGroup.get(person)!))) {
			const isSibling = (other: Block) =>
				other !== block && other.some((person) => siblingGroup.get(person) === group);
			const gathered = blocks.filter(isSibling);
			if (gathered.length === 0) continue;
			const others = blocks.filter((other) => !isSibling(other));
			const at = others.indexOf(block);
			for (const turned of block.length > 1 ? [block, block.toReversed()] : [block]) {
				yield others.toSpliced(at, 1, ...gathered, turned);
				yield others.toSpliced(at, 1, turned, ...gathered);
			}
		}
	}

	// Each step lowers the cost, so this ends by itself, but not always soon.
	for (let round = 0, improved = true; improved && round < 10; round++) {
		improved = false;
		for (let index = 0; index < rows.length; index++) {
			let cost = costOf(index, rows[index]);
			const least = CROSSING_COST * (unavoidable[index] + (unavoidable[index + 1] ?? 0));
			for (const moves of [withSiblingsGathered, withBlockMoved]) {
				for (const { 0: person } of [...rows[index]]) {
					if (cost <= least) break;
					const block = rows[index].find((other) => other.includes(person))!;
					for (const blocks of moves(rows[index], block)) {
						const candidateCost = costOf(index, blocks);
						if (candidateCost < cost) {
							cost = candidateCost;
							rows[index] = blocks;
							improved = true;
						}
					}
				}
			}
			settle(rows[index]);
		}
	}
	return rows;
}

/**
 * The numbers closest to the wanted ones which do not decrease, by merging neighbours that do into
 * their average.
 */
function closestInOrder(wanted: { value: number; weight: number }[]): number[] {
	const merged: { value: number; weight: number; count: number }[] = [];
	for (const { value, weight } of wanted) {
		let current = { value, weight, count: 1 };
		for (let last = merged.at(-1); last && last.value > current.value; last = merged.at(-1)) {
			merged.pop();
			const total = last.weight + current.weight;
			current = {
				value: (last.value * last.weight + current.value * current.weight) / total,
				weight: total,
				count: last.count + current.count
			};
		}
		merged.push(current);
	}
	return merged.flatMap(({ value, count }) => new Array<number>(count).fill(value));
}

/** Puts everyone as close to their parents and children as the order allows. */
function spread(
	rows: Block[][],
	parentLinks: Pair[],
	siblingGroup: Map<string, string>,
	width: number
): Map<string, number> {
	const step = width + PARTNER_GAP;
	const parentsOf = collect(reversed(parentLinks));
	const childrenOf = collect(parentLinks);

	const layers = rows.map((blocks) => {
		let start = 0;
		return blocks.map((block) => {
			const members = block.map((person, i) => ({
				person,
				offset: i * step + width / 2,
				relatives: [...(parentsOf.get(person) ?? []), ...(childrenOf.get(person) ?? [])],
				siblings: blocks
					.flat()
					.filter((b) => b !== person && siblingGroup.get(b) === siblingGroup.get(person))
			}));
			const result = { members, start };
			start += (block.length - 1) * step + width + GAP;
			return result;
		});
	});

	const x = new Map<string, number>();
	for (const layer of layers) {
		for (const { members, start } of layer) {
			for (const { person, offset } of members) x.set(person, start + offset);
		}
	}

	const settle = (layer: (typeof layers)[number]) => {
		const wanted = layer.map(({ members, start }) => {
			const places = (kind: 'relatives' | 'siblings') =>
				members.flatMap((member) =>
					member[kind].map((other) => x.get(other)! - member.offset - start)
				);
			const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
			const near = places('relatives');
			if (near.length > 0) return { value: average(near), weight: near.length };
			// Nothing else says where they belong, so they follow their siblings without pulling them.
			const beside = places('siblings');
			const current = x.get(members[0].person)! - members[0].offset - start;
			return { value: beside.length > 0 ? average(beside) : current, weight: 0.01 };
		});
		closestInOrder(wanted).forEach((shift, i) => {
			const { members, start } = layer[i];
			for (const { person, offset } of members) x.set(person, start + offset + shift);
		});
	};

	for (let round = 0; round < 60; round++) {
		layers.forEach(settle);
		layers.toReversed().forEach(settle);
	}
	return x;
}

/** Places people who are all connected, the leftmost of them at 0. */
function arrangeConnected(
	kinship: Kinship,
	siblingGroup: Map<string, string>,
	coParents: Pair[],
	width: number
): Pick<Places, 'x' | 'row'> {
	const { people, parentLinks, spouses } = kinship;
	const row = generations(kinship, coParents);

	const partners = [...spouses, ...coParents].filter(([a, b]) => row.get(a) === row.get(b));
	const partnerGroups = new Groups(people);
	for (const [a, b] of partners) partnerGroups.join(a, b);
	const partnersOf = new Map(
		[...collect([...partners, ...reversed(partners)])].map(([person, all]) => [
			person,
			[...new Set(all)]
		])
	);
	const blocks = partnerGroups.all().map((group) => lineUp(group, partnersOf));

	const siblingGroups = [
		...collect(people.map((p) => [siblingGroup.get(p)!, p] as const)).values()
	];
	const blockOf = new Map(blocks.flatMap((block) => block.map((p) => [p, block] as const)));
	const relatives = [
		collect(reversed(parentLinks)),
		collect(parentLinks),
		new Map(siblingGroups.flatMap((group) => group.map((p) => [p, group] as const)))
	] as const;
	// Mostly from the youngest, whose ancestors then spread out to both sides.
	const youngestFirst = blocks.toSorted((a, b) => row.get(b[0])! - row.get(a[0])!);
	const starts = youngestFirst
		.filter((_, i) => i < WALKS || i % Math.ceil(blocks.length / WALKS) === 0)
		.map((block) => walkFrom(block, blockOf, row, ...relatives));
	const rows = bestOrder(starts, row, parentLinks, siblingGroup);

	const x = spread(rows, parentLinks, siblingGroup, width);
	const left = Math.min(...x.values()) - width / 2;
	return { row, x: new Map([...x].map(([person, place]) => [person, place - left])) };
}

/**
 * Says where everyone stands in the family tree: partners next to each other, siblings together and
 * the branches of the family apart. `width` is that of a person.
 */
export function arrange(kinship: Kinship, width: number): Places {
	const { people, parentLinks, spouses } = kinship;
	// Who share a parent are siblings here, also when they are not linked as such.
	const siblings = [...kinship.siblings, ...chained(collect(parentLinks).values())];
	const coParents = [...collect(reversed(parentLinks)).values()].flatMap(pairsOf);

	const siblingGroups = new Groups(people);
	for (const [a, b] of siblings) siblingGroups.join(a, b);
	const siblingGroup = new Map(people.map((person) => [person, siblingGroups.of(person)]));

	const connected = new Groups(people);
	for (const [a, b] of [...parentLinks, ...siblings, ...spouses]) connected.join(a, b);

	const places: Places = { x: new Map(), row: new Map(), siblingGroup };
	let left = 0;
	// The largest family first, then those who are not connected to it.
	for (const members of connected.all().sort((a, b) => b.length - a.length)) {
		const inside = ([person]: Pair) => connected.of(person) === connected.of(members[0]);
		const { x, row } = arrangeConnected(
			{
				people: members,
				parentLinks: parentLinks.filter(inside),
				siblings: siblings.filter(inside),
				spouses: spouses.filter(inside)
			},
			siblingGroup,
			coParents.filter(inside),
			width
		);
		for (const person of members) {
			places.x.set(person, left + x.get(person)!);
			places.row.set(person, row.get(person)!);
		}
		left += Math.max(...x.values()) + width / 2 + GAP;
	}
	return places;
}
