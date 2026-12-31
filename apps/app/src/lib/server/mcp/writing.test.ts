import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/client', async () => ({ client: (await import('./test-tools')).client }));

import { answers, listTools, requests, resetAnswers, use } from './test-tools';

const EVENT = '01234567-89ab-cdef-0123-456789abcdef';
const WRITING: [string, object][] = [
	[
		'add_relative',
		{
			relative_of: 8,
			relation: 'sibling',
			first_name: 'Dénes',
			last_name: 'Teszt',
			biological_sex: 'male',
			born: '1931-01-01'
		}
	],
	['update_person', { person_id: 8, changes: { occupations: ['asztalos'] } }],
	['add_life_event', { person_id: 8, type: 'personal', description: 'Költözés', from: '1956' }],
	['update_life_event', { event_id: EVENT, version: 3, changes: { from: '1957' } }],
	['add_recipe', { name: 'Lángos' }],
	['update_recipe', { recipe_id: 5, changes: { notes: 'Több só' } }],
	['write_comment', { on: 'person', id: 8, text: 'Szép!' }]
];

const write = (name: string, input: object) => use(name, input, true);
const inputOf = (name: string) => WRITING.find(([tool]) => tool === name)![1];
const changing = () => requests.mock.calls.filter(([endpoint]) => !endpoint.startsWith('GET'));
const event = { id: EVENT, version: 3, type: 'personal', from: '1956', participants: [] };

beforeEach(() => {
	resetAnswers();
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	Object.assign(answers, {
		'POST /person_and_relationship/{id}': {
			person: { Id: 20, Props: { first_name: 'Dénes', last_name: 'Teszt', invite_code: 'SECRET' } }
		},
		'GET /person/{id}': { Id: 8, Props: { occupations: ['molnár'], religion: 'SECRET' } },
		'PATCH /person/{id}': { Id: 8, Props: { occupations: ['asztalos'], religion: 'SECRET' } },
		'POST /person/{id}/life-events': event,
		'GET /life-event/{id}': event,
		'PATCH /life-event/{id}': { ...event, version: 4, from: '1957' },
		'POST /person/{id}/recipes': { recipe: { Id: 5, Props: { name: 'Lángos' } } },
		'GET /recipe/{id}': { recipe: { Id: 5, Props: { name: 'Lángos', notes: 'Só' } } },
		'PATCH /recipe/{id}': { Id: 5, Props: { name: 'Lángos', notes: 'Több só' } },
		'GET /comment/{id}': { comments: [{ is_mine: false }] },
		'POST /comment/{id}': { message: 'Szép!' }
	});
});

describe('permission to write', () => {
	it('is needed to see the tools, which say that they change something', async () => {
		const reading = (await listTools()).map(({ name }: { name: string }) => name);
		const tools = (await listTools(true)).filter(
			({ name }: { name: string }) => !reading.includes(name)
		);
		expect(tools.map(({ name }: { name: string }) => name).sort()).toEqual(
			WRITING.map(([name]) => name).sort()
		);
		for (const { name, annotations } of tools) {
			expect(annotations).toMatchObject({
				readOnlyHint: false,
				destructiveHint: name.startsWith('update_')
			});
		}
	});

	it.each(WRITING)('%s does nothing without it', async (name, input) => {
		await expect(use(name, input)).rejects.toThrow();
		expect(requests).not.toHaveBeenCalled();
	});

	it.each(WRITING)('%s changes once, as the user of the token', async (name, input) => {
		expect(await write(name, { ...input, user_id: 99 })).toMatchObject({ saved: true });
		expect(changing()).toHaveLength(1);
		expect(changing()[0][1].params.header).toEqual({ 'X-User-ID': 7 });
	});

	it.each(WRITING)('%s changes nothing before the notice is accepted', async (name, input) => {
		answers['GET /settings'] = { notice_version: '2000-01-01' };
		expect((await write(name, input)).error).toContain('/accept-privacy');
		expect(changing()).toEqual([]);
	});

	it.each(WRITING)('%s says when the user may not', async (name, input) => {
		for (const key of Object.keys(answers)) if (!key.startsWith('GET')) answers[key] = 401;
		expect((await write(name, input)).error).toMatch(/^Not saved\. .* may not change it\.$/);
	});

	it.each(WRITING)('%s does not claim to know after a failure', async (name, input) => {
		for (const key of Object.keys(answers)) if (!key.startsWith('GET')) answers[key] = 500;
		const { error } = await write(name, input);
		expect(error).toContain('not known whether it was saved');
		expect(error).not.toContain('internal detail');
	});

	it.each(WRITING)('%s sends nothing private back', async (name, input) => {
		expect(JSON.stringify(await write(name, input))).not.toContain('SECRET');
	});
});

describe('what is sent', () => {
	it('adds a relative without making things up', async () => {
		expect(await write('add_relative', inputOf('add_relative'))).toEqual({
			saved: true,
			id: 20,
			name: 'Dénes Teszt',
			relation: 'sibling',
			relative_of: 8,
			note: expect.stringContaining('Do not add them again')
		});
		expect(changing()[0][1]).toMatchObject({
			params: { path: { id: 8 } },
			body: {
				type: 'sibling',
				person: { first_name: 'Dénes', born: '1931-01-01', mothers_first_name: '' }
			}
		});
	});

	it('shows what was there before', async () => {
		expect(await write('update_person', inputOf('update_person'))).toEqual({
			saved: true,
			before: { occupations: ['molnár'] },
			after: { occupations: ['asztalos'] }
		});
		expect(await write('update_recipe', { recipe_id: 5, changes: { notes: null } })).toMatchObject({
			before: { notes: 'Só' }
		});
		expect(changing().at(-1)![1].body).toEqual({ notes: null });
	});

	it('sends the version the model has read, not the newest one', async () => {
		answers['GET /life-event/{id}'] = { ...event, version: 9 };
		await write('update_life_event', inputOf('update_life_event'));
		expect(changing()[0][1].body).toEqual({ version: 3, changes: { from: '1957' } });

		answers['PATCH /life-event/{id}'] = 409;
		const { error } = await write('update_life_event', inputOf('update_life_event'));
		expect(error).toContain('changed meanwhile');
	});

	it('passes on what the db-adapter finds wrong', async () => {
		answers['POST /person/{id}/life-events'] = 400;
		const { error } = await write('add_life_event', inputOf('add_life_event'));
		expect(error).toBe('Not saved: internal detail 400');
	});

	it('gives a recipe to the user, or to whom they say', async () => {
		await write('add_recipe', { name: 'Lángos' });
		await write('add_recipe', { name: 'Lángos', person_id: 8 });
		expect(changing().map(([, { params }]) => params.path!.id)).toEqual([7, 8]);
	});

	it.each([
		['update_person', { person_id: 8, changes: {} }],
		['update_person', { person_id: 8, changes: { religion: 'x' } }],
		['update_person', { person_id: 8, changes: { google_id: 'x' } }],
		['update_person', { person_id: 8, changes: { limit: 1e9 } }],
		['update_person', { person_id: 8, changes: { first_name: null } }],
		['update_person', { person_id: 8, changes: { born: '1931' } }],
		['update_life_event', { event_id: EVENT, version: 3, changes: { photos: null } }],
		['update_life_event', { event_id: EVENT, changes: { from: '1957' } }],
		['update_recipe', { recipe_id: 5, changes: { photos: [] } }],
		['update_person', { person_id: 8, changes: { mothers_first_name: null } }],
		['update_person', { person_id: 8, changes: { mothers_last_name: null } }],
		['add_recipe', { name: ' ' }]
	])('refuses %s %j', async (name, input) => {
		expect((await write(name, input)).error).toBeTruthy();
		expect(changing()).toEqual([]);
	});
});

describe('a text that was too long to be read whole', () => {
	const long = 'a'.repeat(8001);

	it.each([
		[
			'update_person',
			'occupations',
			'GET /person/{id}',
			{ Id: 8, Props: { occupations: [long] } },
			{ person_id: 8 }
		],
		[
			'update_recipe',
			'notes',
			'GET /recipe/{id}',
			{ recipe: { Id: 5, Props: { notes: long } } },
			{ recipe_id: 5 }
		]
	])(
		'is not replaced by %s, but the rest can change',
		async (name, field, endpoint, stored, target) => {
			answers[endpoint] = stored;
			const { error } = await write(name, {
				...target,
				changes: { [field]: field === 'notes' ? 'Tidy' : ['Tidy'] }
			});
			expect(error).toContain(`${field} is longer`);
			expect(changing()).toEqual([]);

			const other = name === 'update_person' ? { first_name: 'Éva' } : { name: 'Lángos' };
			expect((await write(name, { ...target, changes: other })).saved).toBe(true);
		}
	);
});

describe('write_comment', () => {
	it.each([
		['person', 8, 'GET /comment/{id}', { is_mine: true }],
		['life_event', EVENT, 'GET /life-event/{id}/comment', { is_mine: true }],
		['recipe', 5, 'GET /recipe/{id}/comment', { commenter: { id: 7 } }]
	])('does not replace an earlier comment on a %s', async (on, id, endpoint, own) => {
		answers[endpoint] = { comments: [own] };
		const { error } = await write('write_comment', { on, id, text: 'Új' });
		expect(error).toContain('already has a comment');
		expect(changing()).toEqual([]);
	});

	it('writes nothing if it cannot tell', async () => {
		answers['GET /comment/{id}'] = 500;
		expect((await write('write_comment', inputOf('write_comment'))).error).toBeTruthy();
		expect(changing()).toEqual([]);
	});
});
