import { deleteRecord, getRecords, type HealthRecord } from './api';

/** The records of one person as far as the viewer may see them. */
export class RecordList {
	records: HealthRecord[] = $state.raw([]);
	canEdit = $state(false);
	/** Http status of the load if it failed. */
	failure: number | null = $state(null);
	loading = $state(true);

	constructor(readonly personId: number) {}

	/** Nothing stays when it fails, as the viewer may not be allowed to see it anymore. */
	async load(): Promise<void> {
		const result = await getRecords(this.personId);
		this.loading = false;
		this.failure = result.ok ? null : result.status;
		this.records = result.ok ? result.data.records : [];
		this.canEdit = result.ok && result.data.can_edit;
	}

	saved(record: HealthRecord): void {
		this.records = [...this.records.filter((r) => r.id !== record.id), record];
	}

	removed(id: string): void {
		this.records = this.records.filter((r) => r.id !== id);
	}
}

/** Whether every record of the person is gone. */
export async function deleteAllRecords(personId: number): Promise<boolean> {
	const found = await getRecords(personId);
	if (!found.ok) return false;
	const results = await Promise.all(found.data.records.map((r) => deleteRecord(r.id, r.version)));
	return results.every((result) => result.ok);
}
