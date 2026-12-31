import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { client } from '$lib/api/client';
import { userHeader } from '$lib/server/proxy';
import { plain } from '$lib/plain';
import { known, linkDetails, nameOf, profile, treePerson } from '../shape';
import { addReadingTool, page, read, ToolError, type Viewer } from '../tool';
import { loadTree, type Tree } from '../tree';
import { offset, personId } from './inputs';

function family(tree: Tree, id: number) {
	const { parents, spouses, siblings } = tree.kin;
	const person = (other: number) => ({ id: other, name: nameOf(tree.people.get(other) ?? {}) });
	const seen = (ids: Set<number> | undefined) =>
		[...(ids ?? [])].filter((other) => tree.people.has(other));
	const parentsOf = (other: number) => seen(parents.get(other));

	return {
		parents: parentsOf(id).map((other) => ({
			...person(other),
			...linkDetails(tree.parentLink(id, other))
		})),
		spouses: seen(spouses.get(id)).map((other) => ({
			...person(other),
			...linkDetails(tree.spouseLink(id, other))
		})),
		// The others can be told from their parents.
		siblings_without_known_shared_parent: seen(siblings.get(id))
			.filter((other) => !parentsOf(other).some((parent) => parentsOf(id).includes(parent)))
			.map(person)
	};
}

export function addPeopleTools(server: McpServer, viewer: Viewer): void {
	const { userId } = viewer;

	addReadingTool(
		server,
		viewer,
		'whoami',
		{
			title: 'Who am I',
			description:
				'The id and name of the user, whose account is connected. "I", "my father" and so on start from this person.',
			input: z.object({})
		},
		async () => {
			const me = await read(
				'The connected account',
				client.GET('/person/{id}', {
					params: { path: { id: userId }, header: userHeader(userId) }
				})
			);
			return { id: userId, name: nameOf(me.Props ?? {}) };
		}
	);

	addReadingTool(
		server,
		viewer,
		'find_people',
		{
			title: 'Find people',
			description:
				'Finds people of the family by name and gives their ids, which the other tools need. Also gives dates of birth and death, and how each person is related to the user, to tell people with the same name apart. The nearest relatives come first. Without a name it lists everyone the user has in their family tree, and further people whose profile they manage, for whom no relation is given.',
			input: z.object({
				name: z
					.string()
					.max(200)
					.optional()
					.describe('One or more parts of the name, in any order. Accents and case do not matter.'),
				offset
			})
		},
		async ({ name, offset }) => {
			const tree = await loadTree(userId);
			const relations = tree.relationsOf(userId);
			const words = plain(name).split(/\s+/).filter(Boolean);
			const steps = (id: number) => relations.get(id)?.steps ?? Infinity;
			const people = [...tree.people.values()]
				.filter((person) => words.every((word) => plain(nameOf(person)).includes(word)))
				// Not a difference, as that of two infinite distances is not a number.
				.sort((a, b) =>
					steps(a.id) === steps(b.id) ? a.id - b.id : steps(a.id) < steps(b.id) ? -1 : 1
				)
				.map((person) =>
					known({ ...treePerson(person), relation_to_user: relations.get(person.id)?.relation })
				);
			return page('people', people, offset);
		}
	);

	addReadingTool(
		server,
		viewer,
		'get_family_tree',
		{
			title: 'Get family tree',
			description:
				'The people around one person, nearest first, with their parents and spouses and how each is related to that person. One step is a parent, child, sibling or spouse: grandparents and nephews are 2 steps away, cousins 3. A person can also be related in other ways than the one given, which is the shortest.',
			input: z.object({
				person_id: personId.describe('Whom to start from. The id from whoami or find_people.'),
				steps: z.number().int().min(1).max(20).default(2),
				offset
			})
		},
		async ({ person_id, steps, offset }) => {
			const tree = await loadTree(userId);
			if (!tree.people.has(person_id)) {
				throw new ToolError(
					'This person is not in the family tree of the user. Look up the id with find_people.'
				);
			}
			const people = [...tree.relationsOf(person_id, steps)].map(([id, { relation }]) =>
				known({ ...treePerson(tree.people.get(id)!), relation, ...family(tree, id) })
			);
			return page('people', people, offset);
		}
	);

	addReadingTool(
		server,
		viewer,
		'get_person',
		{
			title: 'Get person',
			description:
				'The profile of one person: names, birth, death, occupations, languages, interests, notes. Of people who are not close family only the basics are visible. For relatives use get_family_tree, and for what happened in their life get_life_events.',
			input: z.object({ person_id: personId.describe('The id from whoami or find_people.') })
		},
		async ({ person_id }) =>
			profile(
				await read(
					'This person',
					client.GET('/person/{id}', {
						params: { path: { id: person_id }, header: userHeader(userId) }
					})
				)
			)
	);
}
