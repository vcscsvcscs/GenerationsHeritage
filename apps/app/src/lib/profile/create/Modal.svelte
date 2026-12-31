<script lang="ts">
	import Dialog from '$lib/Dialog.svelte';
	import {
		create,
		create_person,
		cancel,
		born,
		mothers_first_name,
		mothers_last_name,
		last_name,
		first_name,
		email,
		biological_sex,
		male,
		female,
		other,
		intersex,
		create_relationship_and_person,
		child,
		sibling,
		parent,
		spouse,
		relation,
		relation_type,
		notes,
		until,
		optional_field,
		from_time,
		lineage,
		error_generic,
		relative_needs_owner
	} from '$lib/paraglide/messages';
	import { isParentChild, LINEAGES, type Lineage } from '$lib/relationship/lineage';
	import type { components } from '$lib/api/api.gen.js';
	import { validatePersonRegistration, validateFamilyRelationship } from './validate_fields';
	import type { Node, Edge } from '@xyflow/svelte';

	let {
		closeModal = () => {},
		onCreation,
		onOnlyPersonCreation = () => {},
		relationshipStartID
	}: {
		closeModal: () => void;
		onCreation: (newNode: Node, newEdges: Edge[]) => void;
		onOnlyPersonCreation: (person: components['schemas']['Person']) => void | undefined;
		relationshipStartID: number | null;
	} = $props();

	const formId = $props.id();

	let draftRelationship: (components['schemas']['FamilyRelationship'] & { type: string }) | null =
		$state({} as components['schemas']['FamilyRelationship'] & { type: string });
	let draftPerson: components['schemas']['PersonRegistration'] = $state(
		{} as components['schemas']['PersonRegistration']
	);
	let error: string | undefined | null = $state();
	let draftLineage: Lineage = $state('biological');

	async function onCreate(event: SubmitEvent) {
		event.preventDefault();
		error = validatePersonRegistration(draftPerson);
		if (error) {
			return;
		}

		if (relationshipStartID !== null) {
			if (draftRelationship !== null) {
				error = validateFamilyRelationship(draftRelationship);
				if (error) {
					return;
				}
			}

			let requestBody = {
				relationship: isParentChild(draftRelationship!.type)
					? { ...draftRelationship, lineage: draftLineage }
					: draftRelationship,
				type: draftRelationship!.type,
				person: draftPerson
			} as {
				person: components['schemas']['PersonRegistration'];
				type?: 'child' | 'parent' | 'spouse' | 'sibling';
				relationship: components['schemas']['FamilyRelationship'];
			};
			let response = await fetch(`/api/person_and_relationship/${relationshipStartID}`, {
				method: 'POST',
				body: JSON.stringify(requestBody),
				headers: {
					'Content-Type': 'application/json'
				}
			});

			if (!response.ok) {
				error = response.status === 403 ? relative_needs_owner() : error_generic();
				return;
			}
			let data = (await response.json()) as {
				person?: components['schemas']['Person'];
				relationships?: components['schemas']['dbtypeRelationship'][];
			};
			if (onCreation !== undefined) {
				let edges: Array<Edge> = [];
				data.relationships?.map((relationship) =>
					edges.push({
						id: 'person' + String(relationship.Id),
						source: 'person' + String(relationship.StartElementId),
						target: 'person' + String(relationship.EndElementId),
						data: {
							...relationship.Props,
							type: relationship.Type
						}
					})
				);

				let newNode = {
					id: 'person' + String(data.person?.Id),
					data: {
						...data.person?.Props,
						id: data.person?.Id
					},
					position: { x: 0, y: 0 },
					type: 'personNode'
				} as Node;
				onCreation(newNode, edges);
			}
		} else {
			let requestBody = draftPerson as components['schemas']['PersonRegistration'];
			let response = await fetch(`/api/person`, {
				method: 'POST',
				body: JSON.stringify(requestBody),
				headers: {
					'Content-Type': 'application/json'
				}
			});
			if (!response.ok) {
				error = 'Error creating person';
				return;
			}

			if (onOnlyPersonCreation !== undefined) {
				onOnlyPersonCreation(await response.json());
			}
		}

		closeModal();
	}
</script>

<Dialog
	title={relationshipStartID !== null ? create_relationship_and_person() : create_person()}
	onClose={closeModal}
	size="lg"
>
	<form id={formId} onsubmit={onCreate} class="w-full">
		<fieldset
			class="fieldset grid w-full grid-cols-1 items-center gap-y-4 md:grid-cols-2 md:gap-x-6"
		>
			{#if error}
				<div role="alert" class="alert alert-error col-span-full">
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-6 w-6 shrink-0 stroke-current"
						fill="none"
						viewBox="0 0 24 24"
					>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"
						/>
					</svg>
					<span>{error}</span>
				</div>
			{/if}
			{#if relationshipStartID !== null}
				<input type="hidden" name="relationshipStartID" value={relationshipStartID} />
				<div class="flex flex-col">
					<label class="label" for="relationship_type">{relation_type()}</label>
					<select
						name="relationship_type"
						class="select w-full"
						id="relationship_type"
						bind:value={draftRelationship.type}
					>
						<option value="child">{child()}</option>
						<option value="parent">{parent()}</option>
						<option value="sibling">{sibling()}</option>
						<option value="spouse">{spouse()}</option>
					</select>
				</div>
				{#if isParentChild(draftRelationship.type)}
					<div class="flex flex-col">
						<label class="label" for="relationship_lineage">{lineage()}</label>
						<select
							name="relationship_lineage"
							class="select w-full"
							id="relationship_lineage"
							bind:value={draftLineage}
						>
							{#each Object.entries(LINEAGES) as [value, label] (value)}
								<option {value}>{label()}</option>
							{/each}
						</select>
					</div>
				{/if}
				<div class="flex flex-col">
					<label class="label" for="relationship_notes"
						>{relation() + ' ' + notes().toLowerCase()}:</label
					>
					<textarea
						name="relationship_notes"
						class="textarea w-full"
						bind:value={draftRelationship.notes}
						placeholder={notes().toLowerCase() + ' ' + optional_field().toLowerCase()}
					></textarea>
				</div>
				<div class="flex flex-col">
					<label class="label" for="relationship_from_time">{from_time()}</label>
					<input
						type="date"
						max="9999-12-31"
						name="relationship_from_time"
						id="relationship_from_time"
						class="input w-full"
						bind:value={
							() => draftRelationship!.from ?? '',
							(value) => (draftRelationship!.from = value || undefined)
						}
					/>
				</div>
				<div class="flex flex-col">
					<label class="label" for="relationship_until">{until()}</label>
					<input
						type="date"
						max="9999-12-31"
						name="relationship_until"
						id="relationship_until"
						class="input w-full"
						bind:value={
							() => draftRelationship!.to ?? '',
							(value) => (draftRelationship!.to = value || undefined)
						}
					/>
				</div>
				<div class="divider margin-t-2 col-span-full"></div>
			{/if}

			<!-- Inputs -->
			<div class="flex flex-col">
				<label class="label" for="first_name">{first_name()}</label>
				<input
					type="text"
					name="first_name"
					id="first_name"
					class="input w-full"
					placeholder={first_name()}
					bind:value={draftPerson.first_name}
				/>
			</div>

			<div class="flex flex-col">
				<label class="label" for="last_name">{last_name()}</label>
				<input
					type="text"
					name="last_name"
					id="last_name"
					class="input w-full"
					placeholder={last_name()}
					bind:value={draftPerson.last_name}
				/>
			</div>

			<div class="flex flex-col">
				<label class="label" for="email">{email()}</label>
				<input
					type="email"
					name="email"
					id="email"
					class="input w-full"
					placeholder={email() + ' ' + optional_field().toLowerCase()}
					bind:value={draftPerson.email}
				/>
			</div>

			<div class="flex flex-col">
				<label class="label" for="birth_date">{born()}</label>
				<input
					type="date"
					max="9999-12-31"
					name="birth_date"
					id="birth_date"
					class="input w-full"
					bind:value={draftPerson.born}
				/>
			</div>

			<div class="flex flex-col">
				<label class="label" for="biological_sex">{biological_sex()}</label>
				<select
					name="biological_sex"
					class="select w-full"
					id="biological_sex"
					bind:value={draftPerson.biological_sex}
				>
					<option value="male">{male()}</option>
					<option value="female">{female()}</option>
					<option value="intersex">{intersex()}</option>
					<option value="other">{other()}</option>
				</select>
			</div>

			<div class="flex flex-col">
				<label class="label" for="mothers_last_name">{mothers_last_name()}</label>
				<input
					type="text"
					name="mothers_last_name"
					id="mothers_last_name"
					class="input w-full"
					placeholder={mothers_last_name()}
					bind:value={draftPerson.mothers_last_name}
				/>
			</div>

			<div class="flex flex-col">
				<label class="label" for="mothers_first_name">{mothers_first_name()}</label>
				<input
					type="text"
					name="mothers_first_name"
					id="mothers_first_name"
					class="input w-full"
					placeholder={mothers_first_name()}
					bind:value={draftPerson.mothers_first_name}
				/>
			</div>
		</fieldset>
	</form>

	{#snippet actions()}
		<button type="button" class="btn btn-ghost" onclick={closeModal}>{cancel()}</button>
		<button type="submit" form={formId} class="btn btn-primary">{create()}</button>
	{/snippet}
</Dialog>
