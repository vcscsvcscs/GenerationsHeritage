import type { components } from '$lib/api/api.gen';
import type { ApiResult } from '$lib/api/call';
import { getSettings, saveSettings } from '$lib/settings/api';
import { isConsentError } from './api';

/** What the account says about health data. The records themselves are never kept here. */
export class HealthState {
	/** When the user consented to health data being stored, as a unix timestamp. */
	consentAt: number | undefined = $state();
	/** Whether a claimed profile has records its owner has not looked at yet. */
	review = $state(false);
	/** False until the settings were read: a failed request says nothing about the consent. */
	known = $state(false);
	/** The box of the consent step. */
	accepted = $state(false);
	/** Whether the consent step is shown because the consent was withdrawn elsewhere. */
	askedAgain = $state(false);

	load(settings: components['schemas']['UserSettings'] | undefined): void {
		if (!settings) return;
		this.known = true;
		this.consentAt = settings.health_consent_at;
		this.review = settings.health_review === true;
	}

	/** For whatever asks for consent anew: the box starts unticked. */
	startAsking(): void {
		this.accepted = false;
		this.askedAgain = false;
	}

	/** Reads what may have changed elsewhere. */
	async refresh(): Promise<boolean> {
		const result = await getSettings();
		if (!result.ok) return false;
		if (this.consentAt !== undefined && result.data.health_consent_at === undefined) this.lost();
		this.load(result.data);
		return true;
	}

	/** Gives or withdraws the consent. Withdrawing deletes the user's own records. */
	async consent(given: boolean): Promise<boolean> {
		const result = await saveSettings({ health_consent: given });
		if (!result.ok) return false;
		this.load(result.data);
		this.startAsking();
		return true;
	}

	async finishReview(): Promise<boolean> {
		const result = await saveSettings({ health_review: false });
		if (result.ok) this.review = false;
		return result.ok;
	}

	/** Whether writing failed because the consent was withdrawn elsewhere. Then it is asked again. */
	refused(result: ApiResult<unknown>): boolean {
		if (!isConsentError(result)) return false;
		this.lost();
		return true;
	}

	private lost(): void {
		this.known = true;
		this.consentAt = undefined;
		this.accepted = false;
		this.askedAgain = true;
	}
}
