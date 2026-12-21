import type { EventParticipant, LifeEvent } from './model';

export const participant = (
	id: number,
	status: EventParticipant['status'] = 'accepted'
): EventParticipant => ({
	key: `p${id}`,
	person: { id, first_name: `P${id}`, last_name: 'Test', hidden: false },
	status,
	is_me: false,
	can_respond: false,
	can_remove: false
});

export const lifeEvent = (props: Partial<LifeEvent> = {}): LifeEvent => ({
	id: 'e',
	version: 1,
	from: null,
	to: null,
	type: 'personal',
	importance: 'medium',
	participants: [participant(1)],
	comment_count: 0,
	can_edit: true,
	can_delete: true,
	...props
});
