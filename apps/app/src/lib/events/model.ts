import {
	mdiAccountHeart,
	mdiAirplane,
	mdiBeach,
	mdiBicycle,
	mdiBriefcase,
	mdiBus,
	mdiCar,
	mdiFerry,
	mdiHorse,
	mdiMapMarkerPath,
	mdiMotorbike,
	mdiRvTruck,
	mdiSubmarine,
	mdiTrain,
	mdiWalk
} from '@mdi/js';
import type { components } from '$lib/api/api.gen';
import type { MediaField, MediaItem } from '$lib/media/types';
import * as m from '$lib/paraglide/messages';

type Schemas = components['schemas'];

export type LifeEvent = Schemas['LifeEvent'];
export type LifeEventInput = Schemas['LifeEventInput'];
export type LifeEventChanges = Schemas['LifeEventChanges'];
export type EventStop = Schemas['EventStop'];
export type EventLocation = Schemas['EventLocation'];
export type EventType = Schemas['LifeEventType'];
export type Importance = Schemas['LifeEventImportance'];
export type Transport = Schemas['TransportMode'];
export type EventPerson = Schemas['EventPerson'];
export type EventParticipant = Schemas['EventParticipant'];
export type Invite = Schemas['LifeEventInvite'];

/** `icon` is an svg path in a 24x24 box. Labels are functions because the language can change. */
type Option = { label: () => string; icon: string };

export const EVENT_TYPES: Record<EventType, Option> = {
	work_study: { label: m.event_type_work_study, icon: mdiBriefcase },
	holiday: { label: m.event_type_holiday, icon: mdiBeach },
	personal: { label: m.event_type_personal, icon: mdiAccountHeart },
	travel: { label: m.event_type_travel, icon: mdiMapMarkerPath }
};

/** Most important first. `size` is the radius of the marker on the map. */
export const IMPORTANCES: Record<Importance, { label: () => string; size: number }> = {
	very_important: { label: m.importance_very_important, size: 18 },
	important: { label: m.importance_important, size: 15 },
	medium: { label: m.importance_medium, size: 12 },
	small: { label: m.importance_small, size: 9 }
};

/** Each mode has its own colour, dash and icon, as dash patterns alone cannot be told apart. */
export const TRANSPORTS: Record<
	Transport,
	Option & { color: string; width: number; dash?: number[] }
> = {
	car: { label: m.transport_car, icon: mdiCar, color: '#e8590c', width: 3 },
	plane: { label: m.transport_plane, icon: mdiAirplane, color: '#0c8ce9', width: 2, dash: [4, 2] },
	submarine: {
		label: m.transport_submarine,
		icon: mdiSubmarine,
		color: '#3b5bdb',
		width: 3,
		dash: [0.6, 1.6]
	},
	ship: { label: m.transport_ship, icon: mdiFerry, color: '#0b9e9e', width: 3, dash: [2.5, 1.5] },
	motorbike: { label: m.transport_motorbike, icon: mdiMotorbike, color: '#c92a2a', width: 1.5 },
	bus: { label: m.transport_bus, icon: mdiBus, color: '#2f9e44', width: 4, dash: [1.5, 1] },
	rv: {
		label: m.transport_rv,
		icon: mdiRvTruck,
		color: '#9c36b5',
		width: 3,
		dash: [4, 1.5, 1, 1.5]
	},
	train: { label: m.transport_train, icon: mdiTrain, color: '#d6336c', width: 4, dash: [3, 0.75] },
	bicycle: { label: m.transport_bicycle, icon: mdiBicycle, color: '#5c940d', width: 1.5 },
	walking: {
		label: m.transport_walking,
		icon: mdiWalk,
		color: '#b8860b',
		width: 2.5,
		dash: [1, 1.5]
	},
	horse: { label: m.transport_horse, icon: mdiHorse, color: '#8d5a2b', width: 2.5, dash: [2, 1] }
};

export const keys = <K extends string>(record: Record<K, unknown>): K[] =>
	Object.keys(record) as K[];

export const eventTitle = (event: Pick<LifeEvent, 'description' | 'type'>): string =>
	event.description?.split('\n')[0].trim() || EVENT_TYPES[event.type].label();

export const participantName = (person: EventPerson): string =>
	person.hidden
		? m.hidden_family_member()
		: [person.first_name, person.last_name].filter(Boolean).join(' ') || '?';

export const accepted = (event: LifeEvent): EventParticipant[] =>
	event.participants.filter((p) => p.status === 'accepted');

/** Whether the person takes part in the event, as far as the user may know. */
export const hasPerson = (event: LifeEvent, personId: number): boolean =>
	accepted(event).some((p) => p.person.id === personId);

export type StopDraft = {
	/** Only identifies the stop in the editor. */
	key: string;
	from: string | null;
	to: string | null;
	description: string;
	type: EventType;
	importance: Importance;
	location: EventLocation | null;
	transport: Transport | null;
	photos: MediaItem[];
};

/** What an event and its stops have in common. */
export type ContentDraft = Omit<StopDraft, 'key' | 'transport' | 'photos'>;

export type EventDraft = ContentDraft & { stops: StopDraft[] } & Record<MediaField, MediaItem[]>;

type Content = LifeEventInput | EventStop;

const contentDraft = (content: Content | undefined) => ({
	from: content?.from ?? null,
	to: content?.to ?? null,
	description: content?.description ?? '',
	type: content?.type ?? ('personal' as const),
	importance: content?.importance ?? ('medium' as const),
	location: content?.location ? { ...content.location } : null
});

export const stopDraft = (stop?: EventStop): StopDraft => ({
	...contentDraft(stop),
	key: crypto.randomUUID(),
	transport: stop?.transport ?? null,
	photos: stop?.photos ?? []
});

export const eventDraft = (event?: LifeEventInput): EventDraft => ({
	...contentDraft(event),
	stops: (event?.stops ?? []).map(stopDraft),
	photos: event?.photos ?? [],
	videos: event?.videos ?? [],
	audios: event?.audios ?? []
});

const contentInput = (draft: ContentDraft) => {
	const description = draft.description.trim();
	const place = draft.location?.description?.trim();
	return {
		from: draft.from,
		to: draft.to,
		type: draft.type,
		importance: draft.importance,
		...(description && { description }),
		...(draft.location && {
			location: {
				lat: draft.location.lat,
				lng: draft.location.lng,
				...(place && { description: place })
			}
		})
	};
};

/** What to send to the server. Only travel events keep stops, and they are where their stops are. */
export function draftInput(draft: EventDraft): LifeEventInput {
	const input = {
		...contentInput(draft),
		...(draft.photos.length > 0 && { photos: draft.photos }),
		...(draft.videos.length > 0 && { videos: draft.videos }),
		...(draft.audios.length > 0 && { audios: draft.audios })
	};
	if (draft.type !== 'travel') return input;
	return {
		...input,
		location: undefined,
		stops: draft.stops.map(({ transport, photos, ...stop }, index) => ({
			...contentInput(stop),
			...(index > 0 && transport && { transport }),
			...(photos.length > 0 && { photos })
		}))
	};
}

/** The fields that differ, to send only those. Null clears a field. */
export function changesBetween(before: LifeEventInput, after: LifeEventInput): LifeEventChanges {
	const names = keys({ ...before, ...after } as Record<keyof LifeEventInput, unknown>);
	const changed = names.filter(
		(name) => JSON.stringify(before[name] ?? null) !== JSON.stringify(after[name] ?? null)
	);
	return Object.fromEntries(changed.map((name) => [name, after[name] ?? null]));
}

export const MEDIA_FIELDS: MediaField[] = ['photos', 'videos', 'audios'];

const stopPhotos = (stops: Pick<EventStop, 'photos'>[] | undefined): MediaItem[] =>
	(stops ?? []).flatMap((stop) => stop.photos ?? []);

/** Every file of the event, with those of its stops. */
export const mediaUrls = (event: Pick<LifeEventInput, MediaField | 'stops'>): string[] =>
	[...MEDIA_FIELDS.flatMap((field) => event[field] ?? []), ...stopPhotos(event.stops)].flatMap(
		({ url }) => url ?? []
	);

const has = (items: MediaItem[], item: MediaItem) => items.some(({ url }) => url === item.url);

/** Repeats what was added to and removed from `before` on the list someone else saved meanwhile. */
export function mergeMedia(
	before: MediaItem[],
	mine: MediaItem[],
	theirs: MediaItem[]
): MediaItem[] {
	return [
		...theirs.filter((item) => !has(before, item) || has(mine, item)),
		...mine.filter((item) => !has(before, item) && !has(theirs, item))
	];
}

/**
 * The draft to save over what someone else stored meanwhile, without losing their files.
 * Changed stops replace theirs as a whole and cannot be matched to them, so photos they added
 * to a stop are kept on the event itself.
 */
export function mergeDraft(
	original: LifeEventInput,
	draft: EventDraft,
	theirs: LifeEventInput
): EventDraft {
	const merged = { ...draft };
	for (const field of MEDIA_FIELDS) {
		merged[field] = mergeMedia(original[field] ?? [], draft[field], theirs[field] ?? []);
	}
	if (!('stops' in changesBetween(original, draftInput(draft)))) return merged;

	const before = stopPhotos(original.stops);
	const stored = stopPhotos(theirs.stops);
	const mine = [...merged.photos, ...stopPhotos(draft.stops)];
	merged.photos = [
		...merged.photos,
		...stored.filter((photo) => !has(before, photo) && !has(mine, photo))
	];
	merged.stops = draft.stops.map((stop) => ({
		...stop,
		photos: stop.photos.filter((photo) => !has(before, photo) || has(stored, photo))
	}));
	return merged;
}

/** Changes the type. A place that was already picked becomes the first stop of a travel event. */
export function withType(draft: EventDraft, type: EventType): EventDraft {
	if (type !== 'travel' || draft.stops.length > 0 || !draft.location) return { ...draft, type };
	const first = { ...stopDraft(), location: draft.location, from: draft.from };
	return { ...draft, type, stops: [first], location: null };
}

export function move<T>(items: T[], index: number, by: number): T[] {
	const target = index + by;
	if (target < 0 || target >= items.length) return items;
	const moved = [...items];
	[moved[index], moved[target]] = [moved[target], moved[index]];
	return moved;
}
