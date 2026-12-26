import type { components } from '$lib/api/api.gen';
import { call, json, type ApiResult } from '$lib/api/call';

type Schemas = components['schemas'];

export type HealthRecord = Schemas['HealthRecord'];
export type HealthRecordInput = Schemas['HealthRecordInput'];
export type HealthRecordChanges = Schemas['HealthRecordChanges'];
export type ConditionTerm = Schemas['ConditionTerm'];
export type ConditionCategory = Schemas['ConditionCategory'];
export type ConditionName = Schemas['ConditionName'];
export type Visibility = Schemas['HealthVisibility'];
export type Audience = Schemas['HealthAudience'];

const path = (id: string) => `/api/health-record/${id}`;

export const getRecords = (personId: number) =>
	call<Schemas['HealthRecords']>(`/api/person/${personId}/health-records`);

export const createRecord = (personId: number, record: HealthRecordInput) =>
	call<HealthRecord>(`/api/person/${personId}/health-records`, json('POST', record));

export const updateRecord = (id: string, version: number, changes: HealthRecordChanges) =>
	call<HealthRecord>(path(id), json('PATCH', { version, changes }));

export const deleteRecord = (id: string, version: number) =>
	call<unknown>(`${path(id)}?version=${version}`, { method: 'DELETE' });

export const getAudience = (personId: number) =>
	call<Audience>(`/api/person/${personId}/health-audience`);

export const getFamilyHealth = () => call<Schemas['FamilyHealth']>('/api/family-health');

export const searchTerms = (q: string, category?: ConditionCategory) =>
	call<Schemas['ConditionTerms']>('/api/condition-terms/search', json('POST', { q, category }));

export const createTerm = (term: Schemas['ConditionTermInput']) =>
	call<ConditionTerm>('/api/condition-terms', json('POST', term));

export const addName = (termId: string, name: ConditionName) =>
	call<ConditionTerm>(`/api/condition-terms/${termId}/names`, json('POST', name));

/** The current record, if saving failed because it was changed in the meantime. */
export const conflictOf = (result: ApiResult<unknown>): HealthRecord | undefined =>
	!result.ok && result.status === 409
		? (result.body as Schemas['HealthRecordConflict'] | undefined)?.current
		: undefined;

/** The term that has the name already, if adding it failed because of that. */
export const existingTerm = (result: ApiResult<unknown>): ConditionTerm | undefined =>
	!result.ok && result.status === 409
		? (result.body as Schemas['ConditionTermConflict'] | undefined)?.term
		: undefined;

/** A 403 can also mean that the user may not do this at all. */
export const isConsentError = (result: ApiResult<unknown>): boolean =>
	!result.ok &&
	result.status === 403 &&
	(result.body as { code?: string } | undefined)?.code === 'consent_required';
