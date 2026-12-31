<script lang="ts">
	import type { components } from '$lib/api/api.gen.ts';
	import { getSmoothStepPath, BaseEdge, type EdgeProps, Position } from '@xyflow/svelte';
	import { LINEAGES, markedLineage } from '$lib/relationship/lineage';

	let {
		sourceX,
		sourceY,
		source,
		sourcePosition,
		sourceHandleId,
		target,
		targetX,
		targetY,
		targetPosition,
		targetHandleId,
		markerEnd,
		style,
		data
	}: EdgeProps = $props();

	let edgeType = (
		data as components['schemas']['FamilyRelationship'] & { type: string }
	).type.toLowerCase();

	let edgeColor: string = $state('stroke: gray;');
	let srcPos: Position = $state(sourcePosition || Position.Bottom);
	let tgtPos: Position = $state(targetPosition || Position.Top);

	// Determine edge styling and positioning based on relationship type and handles
	if (edgeType === 'spouse') {
		edgeColor = 'stroke: var(--color-secondary);';
		// Use handle-based positioning for spouses
		if (sourceHandleId === 'spouse-right') {
			srcPos = Position.Right;
			tgtPos = Position.Left;
		} else if (sourceHandleId === 'spouse-left') {
			srcPos = Position.Left;
			tgtPos = Position.Right;
		} else {
			// Fallback to position-based logic
			if (sourceX < targetX) {
				srcPos = Position.Right;
				tgtPos = Position.Left;
			} else {
				srcPos = Position.Left;
				tgtPos = Position.Right;
			}
		}
	} else if (edgeType === 'child') {
		edgeColor = 'stroke: var(--family-link);';
		// Parent-child: from parent's bottom (child handle) to child's top (parent handle)
		srcPos = Position.Bottom;
		tgtPos = Position.Top;
	} else if (edgeType === 'parent') {
		edgeColor = 'stroke: var(--family-link);';
		// Parent relationship: from child (top) to parent (bottom)
		srcPos = Position.Top;
		tgtPos = Position.Bottom;
	} else if (edgeType === 'sibling') {
		edgeColor = 'stroke: var(--color-accent);';
		// Use handle-based positioning for siblings
		if (sourceHandleId === 'spouse-right') {
			srcPos = Position.Right;
			tgtPos = Position.Left;
		} else if (sourceHandleId === 'spouse-left') {
			srcPos = Position.Left;
			tgtPos = Position.Right;
		} else {
			// Fallback to position-based logic
			if (sourceX < targetX) {
				srcPos = Position.Right;
				tgtPos = Position.Left;
			} else {
				srcPos = Position.Left;
				tgtPos = Position.Right;
			}
		}
	} else {
		edgeColor = 'stroke: gray;';
		// Keep original positions for unknown types
		srcPos = sourcePosition || Position.Bottom;
		tgtPos = targetPosition || Position.Top;
	}

	// Explicit handle overrides (these should take precedence)
	if (sourceHandleId === 'child') {
		srcPos = Position.Bottom;
	}
	if (targetHandleId === 'parent') {
		tgtPos = Position.Top;
	}
	if (sourceHandleId === 'spouse-left') {
		srcPos = Position.Left;
	}
	if (sourceHandleId === 'spouse-right') {
		srcPos = Position.Right;
	}
	if (targetHandleId === 'spouse-left') {
		tgtPos = Position.Left;
	}
	if (targetHandleId === 'spouse-right') {
		tgtPos = Position.Right;
	}

	// Set by the layout for the links between parents and a child.
	const landing = $derived(Number(data?.landing ?? 0));
	const labelSide = $derived((data?.labelSide === undefined ? 'middle' : data.labelSide) as string);

	let [path] = $derived(
		getSmoothStepPath({
			sourceX,
			sourceY,
			sourcePosition: srcPos,
			targetX: targetX + landing,
			targetY,
			targetPosition: tgtPos,
			centerY: data?.bend ? (sourceY + targetY) / 2 + Number(data.bend) : undefined,
			borderRadius: 20, // Add some rounding to make paths smoother
			offset: 20 // Add offset to avoid overlapping with nodes
		})
	);

	// Dashes and a label, so that it does not depend on telling colours apart.
	const lineage = $derived(markedLineage(data));
	const finalStyle = $derived(
		`${edgeColor} stroke-width: 3; stroke-opacity: 0.8; ${lineage ? 'stroke-dasharray: 9 7;' : ''} ${style ?? ''}`
	);

	const LABEL_WIDTH = 320;

	const onEdgeClick = () => {
		window.dispatchEvent(
			new CustomEvent('edge-click', {
				detail: {
					start: source,
					end: target,
					data: data as components['schemas']['FamilyRelationship'] & { type: string }
				}
			})
		);
	};
</script>

<BaseEdge {path} {markerEnd} style={finalStyle} onclick={onEdgeClick} />
<!-- Part of the edge, unlike an edge label, so that a click on it opens the relationship too. -->
{#if lineage && labelSide}
	<foreignObject
		x={targetX + (labelSide === 'middle' ? 0 : landing) - LABEL_WIDTH / 2}
		y={targetY - 40}
		width={LABEL_WIDTH}
		height="30"
		class="pointer-events-none overflow-visible"
	>
		<div class="flex justify-center">
			<span
				class="lineage-label bg-base-100 text-base-content border-base-content pointer-events-auto cursor-pointer rounded-full border px-2 text-[17px] leading-6 font-medium whitespace-nowrap"
				style:transform={labelSide === 'left'
					? 'translateX(calc(12px - 50%))'
					: labelSide === 'right'
						? 'translateX(calc(50% - 12px))'
						: undefined}
			>
				{LINEAGES[lineage]()}
			</span>
		</div>
	</foreignObject>
{/if}
