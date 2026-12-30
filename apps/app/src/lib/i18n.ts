import * as runtime from '$lib/paraglide/runtime';
import { createI18n } from '@inlang/paraglide-sveltekit';

export const i18n = createI18n(runtime, {
	// MCP clients open exactly this address.
	exclude: ['/authorize']
});

import * as messages from '$lib/paraglide/messages';

export type MessageKeys = keyof typeof messages;

export function callMessageFunction(name: MessageKeys): string {
	const fn = messages[name];
	try {
		if (typeof fn === 'function') {
			return fn({
				thing: '',
				field: '',
				page: '',
				name: '',
				size: '',
				number: '',
				count: '',
				inviter: '',
				relation: '',
				other: '',
				used: '',
				limit: '',
				age: '',
				date: '',
				who: ''
			});
		} else {
			throw new Error(`Function ${name} is not callable`);
		}
	} catch (error) {
		console.error(`Error calling message function ${name}:`, error);
		return '';
	}
}
