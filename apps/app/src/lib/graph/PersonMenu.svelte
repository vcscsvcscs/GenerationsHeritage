<script lang="ts">
	import { onMount } from 'svelte';
	import { mdiAccountPlus, mdiDelete, mdiLinkVariant, mdiSilverwareForkKnife } from '@mdi/js';
	import Icon from '$lib/Icon.svelte';
	import {
		add_relationship,
		remove,
		create_relationship_and_person,
		view_recipes
	} from '$lib/paraglide/messages';

	export let id: string;
	export let XUserId: string;
	export let top: number | undefined;
	export let left: number | undefined;
	export let right: number | undefined;
	export let bottom: number | undefined;
	export let onClick: () => void;
	/** Only they themselves can delete the profile of someone with a login. */
	export let hasLogin = false;
	export let mayAddRelative = true;
	export let deleteNode: () => void;
	export let createRelationshipAndNode: () => void;
	export let addRelationship: () => void;
	export let addRecipe: (() => void) | undefined;
	// export let addAdmin: (() => void) | undefined;

	let contextMenu: HTMLUListElement;
	let isAdmin: boolean = false;
	onMount(() => {
		if (top) {
			contextMenu.style.top = `${top}px`;
		}
		if (left) {
			contextMenu.style.left = `${left}px`;
		}
		if (right) {
			contextMenu.style.right = `${right}px`;
		}
		if (bottom) {
			contextMenu.style.bottom = `${bottom}px`;
		}
		fetch(`/api/admin/${id}/${XUserId}`)
			.then((response) => {
				if (response.status === 200) {
					isAdmin = true;
				} else {
					isAdmin = false;
				}
			})
			.catch((error) => {
				console.error('Error fetching admin status:', error);
			});
	});
</script>

<ul
	role="menu"
	tabindex="-1"
	bind:this={contextMenu}
	class="context-menu menu bg-base-100 border-base-300 rounded-box w-64 border shadow-lg"
	onclick={onClick}
	onkeydown={(e) => {
		if (e.key === 'Esc' || e.key === ' ' || e.key === 'Escape') {
			onClick();
		}
	}}
>
	{#if mayAddRelative}
		<li role="none">
			<button role="menuitem" onclick={createRelationshipAndNode}>
				<Icon path={mdiAccountPlus} />
				{create_relationship_and_person()}
			</button>
		</li>
	{/if}
	<li role="none">
		<button role="menuitem" onclick={addRelationship}>
			<Icon path={mdiLinkVariant} />
			{add_relationship()}
		</button>
	</li>
	{#if addRecipe}
		<li role="none">
			<button role="menuitem" onclick={addRecipe}>
				<Icon path={mdiSilverwareForkKnife} />
				{view_recipes()}
			</button>
		</li>
	{/if}
	{#if Number(XUserId) !== Number(id) && isAdmin && !hasLogin}
		<li role="none">
			<button role="menuitem" class="text-error" onclick={deleteNode}>
				<Icon path={mdiDelete} />
				{remove()}
			</button>
		</li>
	{/if}
</ul>

<style>
	.context-menu {
		position: absolute;
		z-index: 10;
	}
</style>
