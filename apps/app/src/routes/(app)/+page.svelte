<script lang="ts">
	import { untrack } from 'svelte';
	import CreateRelationship from '$lib/relationship/Modal.svelte';
	import { nodeTypes, edgeTypes } from '$lib/graph/model';
	import { title, family_tree } from '$lib/paraglide/messages.js';
	import AdminMenu from '$lib/admin/Modal.svelte';

	import { SvelteFlowProvider, SvelteFlow, Controls, MiniMap } from '@xyflow/svelte';
	import '@xyflow/svelte/dist/style.css';
	import type { OnConnectEnd, Node, Edge, NodeEventWithPointer } from '@xyflow/svelte';

	import RememberViewport from '$lib/graph/RememberViewport.svelte';
	import PersonMenu from '$lib/graph/PersonMenu.svelte';
	import CreatePerson from '$lib/profile/create/Modal.svelte';

	import type { components } from '$lib/api/api.gen';
	import type { NodeMenu } from '$lib/graph/model';
	import RecipeListModal from '$lib/recipe/RecipeListModal.svelte';
	import CookbookModal from '$lib/recipe/CookbookModal.svelte';
	import { cookbook, liked_recipes, relative_needs_owner } from '$lib/paraglide/messages.js';

	import { errorMessage } from '$lib/recipe/errors';
	import { handleNodeClick } from '$lib/graph/node_click';

	import { FamilyTree } from '$lib/graph/layout';
	import { tailwindClassToPixels } from '$lib/tailwindSizeToPx';
	import { parseFamilyTree } from '$lib/graph/parse_family_tree';
	import { getApp } from '$lib/app/state.svelte';
	import type { FamilyPerson } from '$lib/family/store.svelte';
	import HamburgerIcon from '$lib/sidebar/hamburgerIcon.svelte';
	import FamilyHealthDialog from '$lib/health/FamilyHealthDialog.svelte';
	import FitHighlight from '$lib/health/FitHighlight.svelte';
	import HighlightBar from '$lib/health/HighlightBar.svelte';
	import { family_health } from '$lib/paraglide/messages.js';

	const app = getApp();
	const { family } = app;
	let selectedRelationship: Edge | undefined = $state(undefined);
	let openPersonMenu: NodeMenu | undefined = $state(undefined);
	let createRelationship = $state(false);
	let adminMenu = $state(false);
	let recipePersonId: number | null = $state(null);
	let recipePersonName = $state('');
	let showCookbook = $state(false);
	let showLikedRecipes = $state(false);
	let showFamilyHealth = $state(false);

	let familyTreeDAG = new FamilyTree();
	const tree = parseFamilyTree(family);
	let layout = familyTreeDAG.getLayoutedElements(
		tree.Nodes,
		tree.Edges,
		tailwindClassToPixels('w-40') || 160,
		tailwindClassToPixels('h-40') || 160,
		'TB'
	);
	let nodes = $state.raw<Node[]>(layout.Nodes);
	let edges = $state.raw<Edge[]>(layout.Edges);

	// Names and pictures may be changed while the tree is shown.
	$effect(() => {
		const people = new Map(family.people.map((person) => [person.id, person]));
		untrack(() => {
			nodes = nodes.map((node) => {
				const person = people.get(Number(node.data.id));
				return person ? { ...node, data: { ...node.data, ...person } } : node;
			});
		});
	});

	// So may the lineage of a link.
	$effect(() => {
		const lineages = new Map(
			family.relationships.map((r) => [`person${r.StartId} person${r.EndId}`, r.Props?.lineage])
		);
		untrack(() => {
			edges = edges.map((edge) => {
				const lineage = lineages.get(`${edge.source} ${edge.target}`);
				return lineage && lineage !== edge.data?.lineage
					? { ...edge, data: { ...edge.data, lineage } }
					: edge;
			});
		});
	});

	let relationshipStart: number | null = $state(null);
	let createPerson = $state(false);

	/** Where the tree was left, or nothing on the first visit, which then shows all of it. */
	const savedViewport = family.viewport;
	/** Lower if the tree was left smaller than usual, which it would not show otherwise. */
	const minZoom = Math.min(0.5, savedViewport?.zoom ?? 0.5);
	let familyHealthButton: HTMLButtonElement | undefined = $state();

	let clientWidth: number | undefined = $state();
	let clientHeight: number | undefined = $state();

	let removePersonFromGraph = (id: number) => {
		family.remove(id);
		nodes = nodes.filter((n) => n.data.id !== id);
		edges = edges.filter((e) => e.source !== 'person' + id && e.target !== 'person' + id);
	};

	let delete_profile = (id: number) => {
		fetch('/api/person/' + id, {
			method: 'DELETE',
			headers: {
				'Content-Type': 'application/json'
			}
		})
			.then((response) => {
				if (response.ok) {
					removePersonFromGraph(id);
				} else {
					alert('Error deleting person');
				}
			})
			.catch((error) => {
				console.error('Error:', error);
			});
	};

	const handleContextMenu: NodeEventWithPointer<MouseEvent> = ({ event, node }) => {
		event.preventDefault();

		if (clientHeight === undefined || clientWidth === undefined) {
			clientHeight = window.innerHeight;
			clientWidth = window.innerWidth;
		}

		if (openPersonMenu !== undefined) {
			openPersonMenu.onClick();
		}

		openPersonMenu = {
			XUserId: String(app.userId),
			onClick: () => {
				openPersonMenu = undefined;
			},
			deleteNode: () => {
				if (app.userId === Number(node.data.id)) {
					relationshipStart = null;
					openPersonMenu = undefined;
					return;
				}

				delete_profile(node.data.id as number);
				openPersonMenu = undefined;
			},
			mayAddRelative: mayAddRelative(Number(node.data.id)),
			createRelationshipAndNode: () => {
				relationshipStart = Number(node.data.id);
				createPerson = true;
				openPersonMenu = undefined;
			},
			addRelationship: () => {
				relationshipStart = Number(node.data.id);
				createRelationship = true;
				selectedRelationship = {
					id: 'relationship' + node.data.id,
					source: String(relationshipStart),
					target: String(node.data.id)
				};
				openPersonMenu = undefined;
			},
			addAdmin: () => {
				relationshipStart = Number(node.data.id);
				openPersonMenu = undefined;
			},
			addRecipe: () => {
				recipePersonId = Number(node.data.id);
				recipePersonName = [node.data.first_name, node.data.last_name].filter(Boolean).join(' ');
				openPersonMenu = undefined;
			},
			id: String(node.data.id),
			hasLogin: node.data.has_login === true,
			top: event.clientY < clientHeight - 200 ? event.clientY : undefined,
			left: event.clientX < clientWidth - 200 ? event.clientX : undefined,
			right: event.clientX >= clientWidth - 200 ? clientWidth - event.clientX : undefined,
			bottom: event.clientY >= clientHeight - 200 ? clientHeight - event.clientY : undefined
		};
	};

	/** Once someone has a login, only they can add relatives to themselves. */
	const mayAddRelative = (id: number) => id === app.userId || !family.person(id)?.has_login;

	const personIdOf = (nodeId: string) => Number(nodeId.replace('person', ''));

	/** Keeps what was created for when the user comes back from another tab. */
	function remember(newNodes: Array<Node> | null, newEdges: Array<Edge> | null) {
		family.add(
			newNodes?.[0] ? (newNodes[0].data as FamilyPerson) : null,
			(newEdges ?? []).map(({ source, target, id, data }) => {
				const { type, ...props } = data ?? {};
				return {
					ElementId: id.replace('person', ''),
					Type: String(type),
					StartId: personIdOf(source),
					StartElementId: String(personIdOf(source)),
					EndId: personIdOf(target),
					EndElementId: String(personIdOf(target)),
					Props: props
				};
			})
		);
	}

	function onCreation(newNodes: Array<Node> | null, newEdges: Array<Edge> | null): void {
		remember(newNodes, newEdges);
		if (newNodes !== null) {
			nodes = [...nodes, ...newNodes];
		}

		if (newEdges !== null) {
			edges = [...edges, ...newEdges];
		}
		let newLayout = familyTreeDAG.getLayoutedElements(
			nodes,
			edges,
			tailwindClassToPixels('w-40') || 160,
			tailwindClassToPixels('h-40') || 160,
			'TB'
		);
		edges = [...newLayout.Edges];
		nodes = [...newLayout.Nodes];
	}

	async function openProfile(id: number, known: components['schemas']['PersonProperties'] = {}) {
		const failure = await app.openProfile(id, known);
		if (failure !== null) alert(errorMessage(failure));
	}

	let handleNodeClickFunc = handleNodeClick((person) => void openProfile(person.id, person));

	let handlePaneClick = () => {
		openPersonMenu = undefined;
	};

	const handleConnectEnd: OnConnectEnd = (event, connectionState) => {
		event.preventDefault();
		const sourceNodeId = connectionState.fromNode?.data.id;
		if (sourceNodeId === undefined) return;
		relationshipStart = Number(sourceNodeId);
		if (connectionState.isValid) {
			createRelationship = true;
			selectedRelationship = {
				id: 'relationship' + connectionState.toNode?.data.id,
				source: String(relationshipStart),
				target: String(connectionState.toNode?.data.id)
			};
			return;
		}

		if (mayAddRelative(relationshipStart)) createPerson = true;
		else alert(relative_needs_owner());
	};
</script>

<svelte:head>
	<title>{title({ page: family_tree() })}</title>
</svelte:head>
<div class="!bg-base-200 flex h-full flex-col">
	<SvelteFlowProvider>
		<SvelteFlow
			bind:nodes
			bind:edges
			onconnectend={handleConnectEnd}
			onedgeclick={({ edge }: { edge: Edge }) => {
				selectedRelationship = edge;
				selectedRelationship.source = String(edge.source.replace('person', ''));
				selectedRelationship.target = String(edge.target.replace('person', ''));
			}}
			onnodeclick={handleNodeClickFunc}
			onnodecontextmenu={handleContextMenu}
			onedgecontextmenu={({ edge }: { edge: Edge }) => {
				selectedRelationship = edge;
				selectedRelationship.source = String(edge.source.replace('person', ''));
				selectedRelationship.target = String(edge.target.replace('person', ''));
			}}
			onpaneclick={handlePaneClick}
			class="!bg-base-200"
			{minZoom}
			{nodeTypes}
			{edgeTypes}
			initialViewport={savedViewport}
			fitView={savedViewport === undefined}
			fitViewOptions={{ padding: 0.15 }}
		>
			<MiniMap class="!bg-base-300 max-md:hidden" />
			<Controls class="!bg-base-300" />
			<RememberViewport onLeave={(viewport) => (family.viewport = viewport)} />
			<FitHighlight />
			{#if openPersonMenu !== undefined}
				<PersonMenu {...openPersonMenu!} />
			{/if}
		</SvelteFlow>
	</SvelteFlowProvider>
</div>

<!-- Outside of the tree, whose layer is below the tab bar. -->
{#if createPerson}
	<CreatePerson
		onOnlyPersonCreation={() => {
			createPerson = false;
		}}
		onCreation={(node, edges) => {
			onCreation([node], edges);
			createPerson = false;
		}}
		closeModal={() => {
			createPerson = false;
		}}
		relationshipStartID={relationshipStart}
	></CreatePerson>
{/if}
{#if selectedRelationship}
	<CreateRelationship
		{createRelationship}
		closeModal={() => {
			createRelationship = false;
			selectedRelationship = undefined;
			relationshipStart = null;
			layout = familyTreeDAG.getLayoutedElements(
				nodes,
				edges,
				tailwindClassToPixels('w-40') || 160,
				tailwindClassToPixels('h-40') || 160,
				'TB'
			);
			edges = [...layout.Edges];
			nodes = [...layout.Nodes];
		}}
		startNode={String(selectedRelationship.source)}
		endNode={String(selectedRelationship.target)}
	/>
{/if}
{#if recipePersonId !== null}
	<RecipeListModal
		personId={recipePersonId}
		currentUserId={app.userId}
		personName={recipePersonName}
		closeModal={() => {
			recipePersonId = null;
			recipePersonName = '';
		}}
	/>
{/if}
{#if showCookbook}
	<CookbookModal
		currentUserId={app.userId}
		closeModal={() => {
			showCookbook = false;
		}}
	/>
{/if}
{#if showLikedRecipes}
	<RecipeListModal
		personId={-1}
		currentUserId={app.userId}
		useMyRecipes={true}
		closeModal={() => {
			showLikedRecipes = false;
		}}
	/>
{/if}
{#if showFamilyHealth}
	<FamilyHealthDialog onClose={() => (showFamilyHealth = false)} />
{/if}
{#if adminMenu}
	<AdminMenu
		createProfile={() => {
			createPerson = true;
			relationshipStart = null;
		}}
		createRelationshipAndProfile={(id: number) => {
			createPerson = true;
			relationshipStart = id;
		}}
		addRelationship={(id: number) => {
			createRelationship = true;
			selectedRelationship = {
				id: 'relationship' + id,
				source: String(id),
				target: String(id)
			};
		}}
		closeModal={() => {
			adminMenu = false;
		}}
		editProfile={(id: number) => void openProfile(id)}
		{removePersonFromGraph}
	/>
{/if}

<!-- Only the buttons take clicks, the tree behind the gaps stays usable. -->
<!-- From xl on the tab bar is at the top too, in the middle. -->
<div
	class="pointer-events-none absolute top-2 right-2 left-2 flex flex-col items-start gap-2 xl:right-[calc(50%+15rem)]"
>
	<div class="flex flex-wrap items-center gap-2 *:pointer-events-auto">
		<HamburgerIcon
			open_admin_panel={() => {
				adminMenu = !adminMenu;
			}}
		/>
		<button
			class="btn btn-sm btn-primary"
			onclick={() => {
				showCookbook = !showCookbook;
			}}
		>
			{cookbook()}
		</button>
		<button
			class="btn btn-sm btn-primary"
			onclick={() => {
				showLikedRecipes = !showLikedRecipes;
			}}
		>
			{liked_recipes()}
		</button>
		<button
			bind:this={familyHealthButton}
			class="btn btn-sm btn-primary"
			onclick={() => (showFamilyHealth = true)}
		>
			{family_health()}
		</button>
	</div>
	<HighlightBar onClear={() => familyHealthButton?.focus()} />
</div>
