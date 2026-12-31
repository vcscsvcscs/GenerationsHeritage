import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/client', async () => ({ client: (await import('./test-tools')).client }));

import { answers, listTools, requests, resetAnswers, use } from './test-tools';

const person = (id: number, first_name: string, biological_sex?: string, more: object = {}) => ({
	id,
	first_name,
	last_name: 'Teszt',
	biological_sex,
	...more
});
const link = (Type: string, StartId: number, EndId: number, Props: object = {}) => ({
	Type,
	StartId,
	EndId,
	Props
});

/**
 * Anna (7), her parents Béla (8) and Cili (9), Béla's brother Dénes (10) with his daughter Éva (11),
 * their parent Ferenc (12), and Géza (13), the adoptive father of Cili. Hugó (14) has no link.
 */
const TREE = {
	people: [
		person(14, 'Hugó'),
		person(12, 'Ferenc'),
		person(7, 'Anna', 'female', { born: '1990-01-01' }),
		person(8, 'Béla', 'male', { died: '2020-01-01' }),
		person(9, 'Cili', 'female'),
		person(10, 'Dénes', 'male', { middle_name: 'Áron' }),
		person(11, 'Éva', 'female'),
		person(13, 'Géza', 'male')
	],
	relationships: [
		link('Parent', 7, 8),
		link('Child', 8, 7),
		link('Child', 9, 7),
		link('Spouse', 8, 9, { from: '1985-05-01' }),
		link('Parent', 8, 12),
		link('Parent', 10, 12),
		link('Parent', 11, 10),
		link('Parent', 9, 13, { lineage: 'adoptive' })
	]
};

beforeEach(() => {
	resetAnswers();
	answers['GET /family-tree-with-spouses'] = TREE;
	vi.spyOn(console, 'log').mockReset();
	vi.spyOn(console, 'error')
		.mockReset()
		.mockImplementation(() => {});
	vi.mocked(console.log).mockImplementation(() => {});
});

describe('the list of tools', () => {
	it('only has tools that read', async () => {
		const tools = await listTools();
		expect(tools.map((tool: { name: string }) => tool.name).sort()).toEqual([
			'find_people',
			'get_comments',
			'get_family_tree',
			'get_life_events',
			'get_person',
			'get_recipe',
			'list_recipes',
			'whoami'
		]);
		for (const tool of tools) {
			expect(tool.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
			expect(tool.description.length).toBeGreaterThan(40);
		}
	});
});

describe('every tool', () => {
	const EVERY: [string, object][] = [
		['whoami', {}],
		['find_people', {}],
		['get_family_tree', { person_id: 7 }],
		['get_person', { person_id: 8 }],
		['get_life_events', { person_ids: [8] }],
		['get_comments', { on: 'person', id: 8 }],
		['list_recipes', {}],
		['get_recipe', { recipe_id: 3 }]
	];

	it.each(EVERY)('%s reads as the user of the token, whatever it is asked', async (name, input) => {
		await use(name, { ...input, user_id: 99, 'X-User-ID': 99 });
		expect(requests.mock.calls.length).toBeGreaterThan(1);
		for (const [, { params }] of requests.mock.calls) {
			expect(params.header).toEqual({ 'X-User-ID': 7 });
		}
	});

	it.each(EVERY)('%s reads nothing before the notice is accepted', async (name, input) => {
		answers['GET /settings'] = { notice_version: '2000-01-01' };
		const { error } = await use(name, input);
		expect(error).toContain('https://app.example/accept-privacy');
		expect(requests.mock.calls.map(([endpoint]) => endpoint)).toEqual(['GET /settings']);
	});

	it('reads nothing when the notice cannot be checked', async () => {
		for (const failure of [500, new Error('unreachable')]) {
			answers['GET /settings'] = failure;
			expect((await use('whoami')).error).toContain('Try again later');
		}
		expect(requests.mock.calls.every(([endpoint]) => endpoint === 'GET /settings')).toBe(true);
	});

	it('gives the same answer for what is missing and what is hidden', async () => {
		const seen = new Set();
		for (const status of [401, 403, 404]) {
			answers['GET /person/{id}'] = status;
			seen.add((await use('get_person', { person_id: 8 })).error);
		}
		expect([...seen]).toEqual([
			expect.stringContaining('it does not exist, or the user may not see it')
		]);
	});

	it('does not pass on details of a failure', async () => {
		answers['GET /person/{id}'] = 500;
		expect((await use('get_person', { person_id: 8 })).error).not.toContain('internal detail');
	});

	it('logs what was used, but not what it was about', async () => {
		answers['GET /family-tree-with-spouses'] = TREE;
		await use('find_people', { name: 'Béla' });
		const logged = JSON.stringify(vi.mocked(console.log).mock.calls);
		expect(logged).toContain('find_people');
		expect(logged).not.toMatch(/Béla|Teszt/);
	});
});

describe('find_people', () => {
	const find = async (name?: string) =>
		(await use('find_people', { name })).people.map((found: { id: number }) => found.id);

	it('ignores accents, case and the order of the names', async () => {
		expect(await find('bela')).toEqual([8]);
		expect(await find('TESZT denes aron')).toEqual([10]);
		expect(await find('nobody')).toEqual([]);
	});

	it('says how people are related to the user, nearest first', async () => {
		const { people, total } = await use('find_people');
		expect(total).toBe(8);
		expect(people[0]).toEqual({
			id: 7,
			name: 'Anna Teszt',
			born: '1990-01-01',
			relation_to_user: 'self'
		});
		const relations = Object.fromEntries(
			people.map((p: { id: number; relation_to_user?: string }) => [p.id, p.relation_to_user])
		);
		expect(relations).toEqual({
			7: 'self',
			8: 'father',
			9: 'mother',
			10: "father's brother",
			11: "father's brother's daughter",
			12: "father's parent",
			13: "mother's adoptive father",
			14: undefined
		});
		expect(people.at(-1).id).toBe(14);
	});
});

describe('get_family_tree', () => {
	it('stops after the steps, and names people beyond them', async () => {
		const { people } = await use('get_family_tree', { person_id: 7, steps: 1 });
		expect(people.map((p: { id: number }) => p.id)).toEqual([7, 8, 9]);
		expect(people[1]).toEqual({
			id: 8,
			name: 'Béla Teszt',
			died: '2020-01-01',
			relation: 'father',
			parents: [{ id: 12, name: 'Ferenc Teszt' }],
			spouses: [{ id: 9, name: 'Cili Teszt', from: '1985-05-01' }]
		});
	});

	it('counts the relation from the person asked for', async () => {
		const { people } = await use('get_family_tree', { person_id: 12, steps: 2 });
		expect(people.map((p: { relation: string }) => p.relation).sort()).toEqual(
			['self', 'son', 'son', "son's daughter", "son's daughter", "son's wife"].sort()
		);
	});

	it('refuses people outside the tree of the user', async () => {
		expect((await use('get_family_tree', { person_id: 99 })).error).toContain('find_people');
	});
});

describe('people the user manages, who are too far away for the tree', () => {
	beforeEach(() => {
		answers['GET /managed_profiles'] = {
			managed: [
				{ id: 50, label: ['Person'], first_name: 'Mária', last_name: 'Távoli' },
				{ id: 51, label: ['Recipe'], first_name: 'Nem', last_name: 'Ember' },
				{ id: 8, label: ['Person'], first_name: 'Régi', last_name: 'Név' }
			]
		};
	});

	it('are found, so that nobody adds them again', async () => {
		const { people } = await use('find_people', { name: 'Távoli' });
		expect(people).toMatchObject([{ id: 50 }]);
		expect((await use('get_family_tree', { person_id: 50 })).error).toBeUndefined();
	});

	it('are people, and do not hide what the tree knows', async () => {
		const { people } = await use('find_people');
		const ids = people.map(({ id }: { id: number }) => id);
		expect(ids).not.toContain(51);
		expect(ids.filter((id: number) => id === 8)).toHaveLength(1);
		expect(JSON.stringify(people)).not.toContain('Régi');
	});
});

describe('get_life_events', () => {
	const event = (id: string, more: object) => ({
		id,
		type: 'personal',
		importance: 'medium',
		participants: [],
		comment_count: 0,
		...more
	});

	beforeEach(() => {
		answers['POST /life-events/search'] = {
			events: [
				event('moved', { from: '1960-05', type: 'personal' }),
				event('school', { from: '1950', to: '1958', type: 'work_study' }),
				event('undated', {})
			]
		};
	});
	const ids = (result: { events: { id: string }[] }) => result.events.map(({ id }) => id);

	it('gives everything, oldest first', async () => {
		const result = await use('get_life_events', { person_ids: [8, 9] });
		expect(ids(result)).toEqual(['school', 'moved', 'undated']);
		expect(requests.mock.lastCall![1].body).toEqual({ person_ids: [8, 9] });
	});

	it('says for whom there is nothing to see', async () => {
		answers['POST /life-events/search'] = {
			events: [event('moved', { participants: [{ person: { id: 8 }, role: 'subject' }] })]
		};
		expect(await use('get_life_events', { person_ids: [8, 9] })).toMatchObject({
			people_without_visible_events: [9]
		});
	});

	it('filters by time, and says what has no date', async () => {
		const range = { person_ids: [8], from: '1955', to: '1959-12-31' };
		const result = await use('get_life_events', range);
		expect(ids(result)).toEqual(['school']);
		expect(result.left_out_without_a_date).toBe(1);
	});

	it('filters by type', async () => {
		const input = { person_ids: [8], types: ['work_study'] };
		expect(ids(await use('get_life_events', input))).toEqual(['school']);
	});

	it('does not say who hidden people are, or exactly where', async () => {
		answers['POST /life-events/search'] = {
			events: [
				event('party', {
					location: { lat: 47.49791, lng: 19.04023 },
					participants: [
						{ status: 'accepted', person: { hidden: true } },
						{ status: 'pending', person: { hidden: false, id: 8, first_name: 'Béla' } }
					]
				})
			]
		};
		const [party] = (await use('get_life_events', { person_ids: [8] })).events;
		expect(party.people).toEqual([
			{ hidden: true },
			{ id: 8, name: 'Béla', invitation: 'pending' }
		]);
		expect(party.place).toEqual({ near: '47.5, 19.04' });
	});

	it.each([
		{ person_ids: [] },
		{ person_ids: Array.from({ length: 21 }, (_, id) => id) },
		{ person_ids: [8], from: 'yesterday' },
		{ person_ids: [8], from: '1950-13' }
	])('refuses %j', async (input) => {
		expect((await use('get_life_events', input)).error).toBeTruthy();
		expect(requests).not.toHaveBeenCalled();
	});
});

describe('get_comments', () => {
	it('takes ids as numbers and as text', async () => {
		answers['GET /recipe/{id}/comment'] = { comments: [] };
		for (const id of [3, '3']) {
			expect(await use('get_comments', { on: 'recipe', id })).toEqual({ total: 0, comments: [] });
			expect(requests.mock.lastCall![1].params.path).toEqual({ id: 3 });
		}
	});

	it.each([
		['person', '01234567-89ab-cdef-0123-456789abcdef'],
		['person', '8/../9'],
		['life_event', '8'],
		['life_event', '../settings']
	])('refuses another kind of id: %s %s', async (on, id) => {
		expect((await use('get_comments', { on, id })).error).toContain('not an id of that kind');
		expect(requests.mock.calls.map(([endpoint]) => endpoint)).toEqual(['GET /settings']);
	});
});

describe('list_recipes', () => {
	it('finds by ingredient and by whoever added it', async () => {
		answers['GET /cookbook'] = {
			entries: [
				{
					recipe: { Id: 1, Props: { name: 'Lángos', ingredients: ['liszt', 'élesztő'] } },
					added_by: { id: 8, first_name: 'Béla', last_name: 'Teszt' }
				},
				{ recipe: { Id: 2, Props: { name: 'Gulyás' } } }
			]
		};
		const names = async (search?: string) =>
			(await use('list_recipes', { search })).recipes.map((r: { name: string }) => r.name);
		expect(await names()).toEqual(['Lángos', 'Gulyás']);
		expect(await names('eleszto')).toEqual(['Lángos']);
		expect(await names('langos bela')).toEqual(['Lángos']);
		expect(await names('gulyas bela')).toEqual([]);
	});
});

describe('long answers', () => {
	const comments = (count: number, length: number) =>
		Array.from({ length: count }, (_, i) => ({
			id: String(i),
			message: `${i}:`.padEnd(length, 'x'),
			commenter: { hidden: true }
		}));
	const get = (offset?: number) => use('get_comments', { on: 'person', id: 8, offset });

	it('come in parts that together hold everything once', async () => {
		answers['GET /comment/{id}'] = { comments: comments(100, 1000) };
		const texts: string[] = [];
		let offset: number | undefined = 0;
		let parts = 0;
		while (offset !== undefined) {
			const part: { total: number; comments: { text: string }[]; next_offset?: number } =
				await get(offset);
			expect(part.total).toBe(100);
			expect(JSON.stringify(part).length).toBeLessThan(31_000);
			texts.push(...part.comments.map(({ text }) => text));
			offset = part.next_offset;
			parts += 1;
		}
		expect(parts).toBeGreaterThan(2);
		expect(texts.map((text) => parseInt(text))).toEqual(Array.from({ length: 100 }, (_, i) => i));
	});

	it('cut a single long text, and say so', async () => {
		answers['GET /comment/{id}'] = { comments: comments(1, 50_000) };
		const {
			comments: [only],
			next_offset
		} = await get();
		expect(only.text).toMatch(/\[cut, the rest is in the app\]$/);
		expect(only.text.length).toBeLessThan(8_100);
		expect(next_offset).toBeUndefined();
	});

	it('are empty past the end', async () => {
		answers['GET /comment/{id}'] = { comments: comments(2, 5) };
		expect(await get(10)).toEqual({ total: 2, comments: [] });
	});
});
