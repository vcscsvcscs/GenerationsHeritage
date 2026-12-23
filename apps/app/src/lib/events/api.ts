import type { components } from '$lib/api/api.gen';
import { call, json, type ApiResult } from '$lib/api/call';
import type { LifeEvent, LifeEventChanges, LifeEventInput } from './model';

type Schemas = components['schemas'];

const path = (id: string) => `/api/life-event/${id}`;

export const searchEvents = (personIds: number[]) =>
	call<Schemas['LifeEvents']>('/api/life-events/search', json('POST', { person_ids: personIds }));

export const getEvent = (id: string) => call<LifeEvent>(path(id));

export const createEvent = (personId: number, event: LifeEventInput, participantIds: number[]) =>
	call<LifeEvent>(
		`/api/person/${personId}/life-events`,
		json('POST', { event, participant_ids: participantIds })
	);

export const updateEvent = (id: string, version: number, changes: LifeEventChanges) =>
	call<LifeEvent>(path(id), json('PATCH', { version, changes }));

export const deleteEvent = (id: string, version: number) =>
	call<unknown>(`${path(id)}?version=${version}`, { method: 'DELETE' });

export const tagPeople = (id: string, personIds: number[]) =>
	call<LifeEvent>(`${path(id)}/participants`, json('POST', { person_ids: personIds }));

export const answerInvite = (id: string, personId: number, accept: boolean) =>
	call<LifeEvent>(`${path(id)}/participants/${personId}`, json('PATCH', { accept }));

/** Withdraws an invite, or makes the person leave the event. */
export const removeParticipant = (id: string, personId: number) =>
	call<unknown>(`${path(id)}/participants/${personId}`, { method: 'DELETE' });

export const getInvites = () => call<Schemas['LifeEventInvites']>('/api/life-events/invites');

/** The current event, if saving failed because someone else changed it in the meantime. */
export const conflictOf = (result: ApiResult<unknown>): LifeEvent | undefined =>
	!result.ok && result.status === 409
		? (result.body as Schemas['LifeEventConflict'] | undefined)?.current
		: undefined;
