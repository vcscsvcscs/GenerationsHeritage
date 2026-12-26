import type { components } from '$lib/api/api.gen';
import { call, json } from '$lib/api/call';

type Admins = { admins?: components['schemas']['Admin'][] };
type Managed = { managed?: components['schemas']['Admin'][] };

export const getAdmins = (personId: number) => call<Admins>(`/api/admin/${personId}`);
export const addAdmin = (personId: number, adminId: number) =>
	call(`/api/admin/${personId}/${adminId}`, { method: 'POST' });
export const removeAdmin = (personId: number, adminId: number) =>
	call(`/api/admin/${personId}/${adminId}`, { method: 'DELETE' });
export const getManagedProfiles = () => call<Managed>('/api/managed_profiles');
export const deleteAccount = () => call('/api/account', { method: 'DELETE' });

export const getSettings = () => call<components['schemas']['UserSettings']>('/api/settings');

export const saveSettings = (changes: components['schemas']['UserSettingsChanges']) =>
	call<components['schemas']['UserSettings']>('/api/settings', json('PATCH', changes));
