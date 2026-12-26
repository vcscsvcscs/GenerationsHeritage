<!-- <svelte:options immutable /> -->

<script lang="ts">
	import { Handle, Position, type NodeProps } from '@xyflow/svelte';
	import type { components } from '$lib/api/api.gen';
	import { mdiCheck } from '@mdi/js';
	import { getApp } from '$lib/app/state.svelte';
	import Icon from '$lib/Icon.svelte';
	import { family_health_marked } from '$lib/paraglide/messages';
	import { isValidConnection } from './connection.js';

	let { data }: { data: NodeProps['data'] & components['schemas']['PersonProperties'] } = $props();

	const { highlight } = getApp();
	const mark = $derived(highlight.of(Number(data.id)));

	const COLORS: Record<string, string> = {
		female: ' bg-secondary text-secondary-content',
		male: ' bg-primary text-primary-content',
		intersex: ' bg-accent text-accent-content'
	};
	const nodeColor = $derived(
		COLORS[String(data.biological_sex)] ?? ' bg-neutral text-neutral-content'
	);
</script>

<div
	class={[
		'card card-compact flex h-40 w-40 flex-col items-center justify-center rounded-full shadow-lg',
		nodeColor,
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

	<div class="avatar mb-2" style="z-index: 2; cursor: pointer;">
		<div class={'w-24 rounded-full border-0 ring-offset-1' + nodeColor}>
			<img
				src={data.profile_picture || 'https://cdn-icons-png.flaticon.com/512/10628/10628885.png'}
				alt="Picture of {data.last_name} {data.first_name}"
			/>
		</div>
	</div>

	<div class="px-2 text-center" style="z-index: 2; cursor: pointer;">
		<h2 class="text-sm leading-tight font-semibold">
			{data.first_name}
			{data.middle_name ? data.middle_name : ''}
			{data.last_name}
		</h2>
		<h3 class="text-xs opacity-70">
			{data.born}{data.death ? ' - ' + data.death : ''}
		</h3>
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
