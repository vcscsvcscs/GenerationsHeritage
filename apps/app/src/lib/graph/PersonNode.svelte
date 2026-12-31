<!-- <svelte:options immutable /> -->

<script lang="ts">
	import { Handle, Position, type NodeProps } from '@xyflow/svelte';
	import type { components } from '$lib/api/api.gen';
	import { mdiCheck } from '@mdi/js';
	import { getApp } from '$lib/app/state.svelte';
	import Icon from '$lib/Icon.svelte';
	import PersonAvatar from '$lib/recipe/PersonAvatar.svelte';
	import { family_health_marked } from '$lib/paraglide/messages';
	import { nameDisplay } from './nameDisplay.svelte';
	import { isValidConnection } from './connection.js';

	let { data }: { data: NodeProps['data'] & components['schemas']['PersonProperties'] } = $props();

	const { highlight } = getApp();
	const mark = $derived(highlight.of(Number(data.id)));

	const RINGS: Record<string, string> = {
		female: 'border-secondary',
		male: 'border-primary',
		intersex: 'border-accent'
	};
	const ring = $derived(RINGS[String(data.biological_sex)] ?? 'border-neutral');
	const born = $derived(data.born?.slice(0, 4) ?? '');
	const died = $derived(data.died?.slice(0, 4));
</script>

{#snippet name()}
	<h2 class="wrap-anywhere line-clamp-2 leading-tight font-semibold">
		{data.first_name}
		{data.middle_name ? data.middle_name : ''}
		{data.last_name}
	</h2>
	<p class="text-sm leading-tight opacity-80">{died ? `${born} – ${died}` : born}</p>
{/snippet}

<div
	class={[
		'group bg-base-100 text-base-content relative h-40 w-40 rounded-full border-4 shadow-md transition-shadow hover:shadow-lg',
		ring,
		mark === 'marked' && 'outline-base-content outline-4 outline-offset-4 outline-solid',
		mark === 'dimmed' && 'opacity-30'
	]}
>
	<div class={['absolute inset-0', !nameDisplay.below && 'group-hover:grayscale']}>
		<PersonAvatar person={data} size="h-full w-full text-5xl" />
	</div>
	{#if mark === 'marked'}
		<span
			class="bg-base-content text-base-100 border-base-100 absolute top-0 right-0 z-4 rounded-full border-2 p-1"
		>
			<Icon path={mdiCheck} />
			<span class="sr-only">{family_health_marked()}</span>
		</span>
	{/if}
	<Handle
		class="customHandle"
		id="spouse-left"
		{isValidConnection}
		position={Position.Left}
		isConnectable={true}
		type="source"
	/>
	<Handle
		class="customHandle"
		id="spouse-right"
		{isValidConnection}
		position={Position.Right}
		isConnectable={true}
		type="source"
	/>
	<Handle
		class="customHandle"
		id="spouse-left"
		{isValidConnection}
		position={Position.Left}
		isConnectable={true}
		type="target"
	/>
	<Handle
		class="customHandle"
		id="spouse-right"
		{isValidConnection}
		position={Position.Right}
		isConnectable={true}
		type="target"
	/>
	<Handle
		class="customHandle"
		id="child"
		{isValidConnection}
		isConnectable={true}
		position={Position.Bottom}
		type="source"
		style="z-index: 1;"
	/>

	<Handle
		class="customHandle"
		{isValidConnection}
		position={Position.Left}
		isConnectable={true}
		type="target"
		isConnectableStart={false}
	/>

	<Handle
		class="customHandle"
		{isValidConnection}
		position={Position.Right}
		isConnectable={true}
		type="target"
		isConnectableStart={false}
	/>
	<Handle
		class="customHandle"
		{isValidConnection}
		position={Position.Left}
		isConnectable={true}
		type="source"
		isConnectableStart={true}
	/>

	<Handle
		class="customHandle"
		{isValidConnection}
		position={Position.Right}
		isConnectable={true}
		type="source"
		isConnectableStart={true}
	/>
	<Handle
		class="customHandle"
		id="parent"
		{isValidConnection}
		position={Position.Top}
		isConnectable={true}
		type="target"
		isConnectableStart={false}
	/>

	<!-- Opens the profile. Around it the edge of the picture stays free to draw a relationship from. -->
	<div class="absolute inset-5 z-2 cursor-pointer rounded-full"></div>

	{#if nameDisplay.below}
		<!-- On the link to the children, which starts right below the picture. -->
		<div
			class="bg-base-100 border-base-300 rounded-field absolute top-[calc(100%-1.25rem)] left-1/2 z-3 w-max max-w-44 -translate-x-1/2 cursor-pointer border px-2.5 py-0.5 text-center shadow-sm"
		>
			{@render name()}
		</div>
	{:else}
		<div
			class="name-overlay pointer-events-none absolute inset-0 z-3 flex flex-col items-center justify-center rounded-full bg-black/50 p-4 text-center text-white opacity-0 transition-opacity group-hover:opacity-100"
		>
			{@render name()}
		</div>
	{/if}
</div>

<style>
	/* The flow puts the keyboard focus on its own element around this one. */
	:global(.svelte-flow__node:focus-visible) .name-overlay {
		opacity: 1;
	}
	:global(div.customHandle) {
		width: 100%;
		height: 100%;
		background: blue;
		position: absolute;
		top: 0;
		left: 0;
		border-radius: 0;
		transform: none;
		border: none;
		opacity: 0;
	}
</style>
