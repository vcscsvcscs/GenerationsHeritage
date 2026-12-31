<!-- <svelte:options immutable /> -->

<script lang="ts">
	import { Handle, Position, type NodeProps } from '@xyflow/svelte';
	import type { components } from '$lib/api/api.gen';
	import { mdiCheck } from '@mdi/js';
	import { getApp } from '$lib/app/state.svelte';
	import Icon from '$lib/Icon.svelte';
	import PersonAvatar from '$lib/recipe/PersonAvatar.svelte';
	import { family_health_marked } from '$lib/paraglide/messages';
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

<div
	class={[
		'bg-base-100 text-base-content relative flex h-40 w-40 flex-col items-center justify-center rounded-full border-4 shadow-md transition-shadow hover:shadow-lg',
		ring,
		mark === 'marked' && 'outline-base-content outline-4 outline-offset-4 outline-solid',
		mark === 'dimmed' && 'opacity-30'
	]}
>
	{#if mark === 'marked'}
		<span
			class="bg-base-content text-base-100 border-base-100 absolute top-0 right-0 z-3 rounded-full border-2 p-1"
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

	<div class="mb-1.5" style="z-index: 2; cursor: pointer;">
		<PersonAvatar person={data} size="h-20 w-20 text-2xl" />
	</div>

	<div class="max-w-34 px-2 text-center" style="z-index: 2; cursor: pointer;">
		<h2 class="line-clamp-2 text-sm leading-tight font-semibold">
			{data.first_name}
			{data.middle_name ? data.middle_name : ''}
			{data.last_name}
		</h2>
		<p class="text-base-content/70 text-xs">{died ? `${born} – ${died}` : born}</p>
	</div>
</div>

<style>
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
