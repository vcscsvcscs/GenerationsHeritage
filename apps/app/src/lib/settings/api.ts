import type { components } from '$lib/api/api.gen';
import { call, json } from '$lib/api/call';

export const saveSettings = (changes: components['schemas']['UserSettingsChanges']) =>
	call<components['schemas']['UserSettings']>('/api/settings', json('PATCH', changes));
