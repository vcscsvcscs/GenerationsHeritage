import type { components } from '$lib/api/api.gen';
import {
	lineage_adoptive,
	lineage_biological,
	lineage_step,
	lineage_unknown
} from '$lib/paraglide/messages';

export type Lineage = NonNullable<components['schemas']['FamilyRelationship']['lineage']>;

export const LINEAGES: Record<Lineage, () => string> = {
	biological: lineage_biological,
	adoptive: lineage_adoptive,
	step: lineage_step,
	unknown: lineage_unknown
};

export function isParentChild(type: unknown): boolean {
	return ['parent', 'child'].includes(String(type).toLowerCase());
}

/** The lineage a link is drawn differently for, if it is one. */
export function markedLineage(data: Record<string, unknown> | undefined): Lineage | null {
	const lineage = data?.lineage;
	return isParentChild(data?.type) && (lineage === 'adoptive' || lineage === 'step')
		? lineage
		: null;
}
