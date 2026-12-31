<script lang="ts">
	import {
		add_relationship,
		back,
		cancel,
		close,
		edit,
		save as saveLabel,
		child,
		from_time,
		id,
		lineage,
		notes,
		parent,
		relation,
		relationship_conflict,
		relationship_details_hidden,
		relationship_needs_consent,
		relation_type,
		verified,
		sibling,
		spouse,
		until
	} from '$lib/paraglide/messages';
	import { getApp } from '$lib/app/state.svelte';
	import { errorMessage } from '$lib/recipe/errors';
	import { isParentChild, LINEAGES, type Lineage } from '$lib/relationship/lineage';
	import Dialog from '$lib/Dialog.svelte';
	import type { components } from '$lib/api/api.gen';

	let {
		closeModal,
		editorMode = false,
		createRelationship = false,
		startNode = undefined,
		endNode = undefined
	} = $props<{
		closeModal: () => void;
		editorMode?: boolean;
		createRelationship?: boolean;
		startNode?: string;
		endNode?: string;
	}>();

	const app = getApp();
	let busy = $state(false);
	let error: string | null = $state(null);
	let relationships: components['schemas']['dbtypeRelationship'][] = $state([]);
	let newRelationship: components['schemas']['FamilyRelationship'] = $state({
		notes: ''
	});
	let relationshiptype: components['schemas']['RelationshipType'] = $state('sibling');

	let newLineage: Lineage = $state('biological');
	// Both directions of a link share it, so it is shown and edited once.
	const link = $derived(relationships.find((r) => isParentChild(r.Type) && !r.Props?.restricted));
	const restricted = $derived(relationships.some((r) => r.Props?.restricted));

	function setLineage(value: Lineage) {
		for (const r of relationships) {
			if (isParentChild(r.Type) && r.Props) r.Props.lineage = value;
		}
	}

	async function getRelationships(startId: string, endId: string) {
		if (
			startId === undefined ||
			endId === undefined ||
			startId === '' ||
			endId === '' ||
			startId === endId
		) {
			return;
		}

		const response = await fetch(`/api/relationship/${startId}/${endId}`, {
			method: 'GET',
			headers: {
				'Content-Type': 'application/json'
			}
		});

		if (!response.ok) {
			console.log('Cannot get relationships, status: ' + response.status);
			return;
		}

		relationships.push((await response.json()) as components['schemas']['dbtypeRelationship']);
	}

	if (!createRelationship) {
		getRelationships(startNode, endNode);
		getRelationships(endNode, startNode);
	}

	async function save() {
		for (const r of relationships) {
			if (!r.Props) {
				console.log('No properties found for relationship', r);
				continue;
			}
			console.debug('Saving relationship', r.StartId, r.EndId, r.Props);
			const patchBody: components['schemas']['FamilyRelationship'] = r.Props!;

			const response = await fetch(`/api/relationship/${r.StartId}/${r.EndId}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(patchBody)
			});

			if (!response.ok) {
				console.error(`Failed to save relationship ${r.StartId} → ${r.EndId}`);
			}

			if (response.status === 200) {
				if (r.Props.lineage) {
					app.family.setLineage(r.StartId!, r.EndId!, r.Props.lineage);
				}
				console.debug(`Relationship ${r.StartId} → ${r.EndId} saved successfully`);
			} else {
				console.error(`Failed to save relationship ${r.StartId} → ${r.EndId}`);
			}
		}
		editorMode = !editorMode;
	}

	async function createNewRelationship() {
		if (relationships.length > 0) {
			alert('Relationship already exists');
			createRelationship = false;

			return;
		}

		if (!startNode || !endNode) {
			alert('Please select nodes');
			return;
		}

		if (busy) return;
		busy = true;
		const status = await app.family.addRelationship({
			id1: Number(startNode),
			id2: Number(endNode),
			type: relationshiptype,
			relationship: isParentChild(relationshiptype)
				? { ...newRelationship, lineage: newLineage }
				: newRelationship
		});
		busy = false;
		if (status !== 200 && status !== 202) {
			error = status === 409 ? relationship_conflict() : errorMessage(status);
			return;
		}
		if (status === 202) alert(relationship_needs_consent());
		closeModal();
	}
</script>

<Dialog title={relation()} onClose={closeModal}>
	{#if error}
		<div class="alert alert-error alert-soft" role="alert">{error}</div>
	{/if}
	{#if createRelationship}
		<!-- Relationship type selector -->
		<div class="form-control mt-4">
			<label for="relationshiptype" class="label">{relation_type()}</label>
			<select
				id="relationshiptype"
				bind:value={relationshiptype}
				class="select select-bordered w-full"
			>
				<option value="sibling">{sibling()}</option>
				<option value="child">{child()}</option>
				<option value="parent">{parent()}</option>
				<option value="spouse">{spouse()}</option>
			</select>
		</div>
		<div class="form-control mt-1">
			<p><strong>{id().toLowerCase()}:</strong>{startNode}</p>
		</div>
		<div class="form-control mt-1">
			<label for="endNode" class="label">{relation() + ' ' + id().toLowerCase()}:</label>
			<input id="endNode" type="text" bind:value={endNode} class="input input-bordered w-full" />
		</div>
	{/if}
	{#if !createRelationship}
		<div class="form-control mt-2">
			<p>
				<strong>{id()} 1:</strong>
				{startNode}
			</p>
			<p>
				<strong>{id()} 2:</strong>
				{endNode}
			</p>
		</div>
		{#if restricted}
			<p class="mt-2 text-sm opacity-70">{relationship_details_hidden()}</p>
		{/if}
		{#if link}
			<div class="form-control mt-2">
				{#if editorMode}
					<label for="lineage" class="label">{lineage()}</label>
					<select
						id="lineage"
						class="select select-bordered w-full"
						value={link.Props?.lineage ?? 'biological'}
						onchange={(event) => setLineage(event.currentTarget.value as Lineage)}
					>
						{#each Object.entries(LINEAGES) as [value, label] (value)}
							<option {value}>{label()}</option>
						{/each}
					</select>
				{:else}
					<p><strong>{lineage()}:</strong> {LINEAGES[link.Props?.lineage ?? 'biological']()}</p>
				{/if}
			</div>
		{/if}
		<!-- Editor mode: show all existing relationships -->
		{#each relationships as r, index}
			<div class="border-base-300 mt-4 rounded border p-4">
				<div class="form-control">
					<p><strong>{relation_type()}:</strong> {r.Type}</p>
				</div>
				<div class="form-control mt-2">
					<p><strong>{verified()}:</strong> {r.Props?.verified ? '✓' : '–'}</p>
				</div>
				<!-- Left alone when they are not sent, so that saving cannot wipe them. -->
				{#if !r.Props?.restricted}
					<div class="form-control mt-2">
						{#if editorMode}
							<label for={`notes-${index}`} class="label">{notes()}</label>
							<textarea
								id={`notes-${index}`}
								bind:value={relationships[index].Props!.notes}
								class="textarea textarea-bordered w-full"
							></textarea>
						{:else}
							<p><strong>{notes()}:</strong> {relationships[index].Props?.notes}</p>
						{/if}
					</div>
				{/if}
				<div class="form-control mt-2">
					{#if editorMode}
						<label for={`from-${index}`} class="label">{from_time()}</label>
						<input
							id={`from-${index}`}
							type="date"
							bind:value={relationships[index].Props!.from}
							class="input input-bordered w-full"
						/>
					{:else}
						<p><strong>{from_time()}:</strong> {r.Props?.from}</p>
					{/if}
				</div>
				<div class="form-control mt-2">
					{#if editorMode}
						<label for={`to-${index}`} class="label">{until()}</label>
						<input
							id={`to-${index}`}
							type="date"
							bind:value={relationships[index].Props!.to}
							class="input input-bordered w-full"
						/>
					{:else}
						<p><strong>{until()}:</strong> {r.Props?.to}</p>
					{/if}
				</div>
			</div>
		{/each}
	{:else}
		<!-- Creator mode: only one relationship -->
		<div class="border-base-300 mt-4 rounded border p-4">
			{#if isParentChild(relationshiptype)}
				<div class="form-control">
					<label for="new-lineage" class="label">{lineage()}</label>
					<select id="new-lineage" bind:value={newLineage} class="select select-bordered w-full">
						{#each Object.entries(LINEAGES) as [value, label] (value)}
							<option {value}>{label()}</option>
						{/each}
					</select>
				</div>
			{/if}
			<div class="form-control mt-2">
				<label for="notes" class="label">{notes()}</label>
				<textarea
					id="notes"
					bind:value={newRelationship.notes}
					class="textarea textarea-bordered w-full"
				></textarea>
			</div>
			<div class="form-control mt-2">
				<label for="from" class="label">{from_time()}</label>
				<input
					id="from"
					type="date"
					bind:value={newRelationship.from}
					class="input input-bordered w-full"
				/>
			</div>
			<div class="form-control mt-2">
				<label for="to" class="label">{until()}</label>
				<input
					id="to"
					type="date"
					bind:value={newRelationship.to}
					class="input input-bordered w-full"
				/>
			</div>
		</div>
	{/if}

	{#snippet actions()}
		{#if createRelationship}
			<button class="btn btn-ghost" onclick={closeModal}>{cancel()}</button>
			<button class="btn btn-primary" onclick={createNewRelationship} disabled={busy}>
				{add_relationship()}
			</button>
		{:else if editorMode}
			<button class="btn btn-ghost" onclick={() => (editorMode = false)}>{back()}</button>
			<button class="btn btn-primary" onclick={save}>{saveLabel()}</button>
		{:else}
			<button class="btn btn-ghost" onclick={closeModal}>{close()}</button>
			<button class="btn btn-primary" onclick={() => (editorMode = true)}>{edit()}</button>
		{/if}
	{/snippet}
</Dialog>
