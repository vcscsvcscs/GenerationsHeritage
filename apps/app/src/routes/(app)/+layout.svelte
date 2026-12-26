<script lang="ts">
	import { onMount } from 'svelte';
	import { mdiBell, mdiCog, mdiEarth, mdiFamilyTree } from '@mdi/js';
	import { page } from '$app/state';
	import { setApp, AppState } from '$lib/app/state.svelte';
	import EventDetails from '$lib/events/EventDetails.svelte';
	import EventEditor from '$lib/events/EventEditor.svelte';
	import InvitesDialog from '$lib/events/InvitesDialog.svelte';
	import HealthReview from '$lib/health/HealthReview.svelte';
	import { i18n } from '$lib/i18n';
	import Icon from '$lib/Icon.svelte';
	import {
		family_tree,
		invites,
		map as mapLabel,
		navigation,
		settings
	} from '$lib/paraglide/messages';
	import PersonModal from '$lib/profile/Modal.svelte';
	import { applyStoredSettings } from '$lib/settings/applyStored';

	let { data, children } = $props();

	const app = setApp(new AppState(data.tree, data.id));
	app.health.load(data.settings);
	/** Closed without finishing: asked again the next time the app is opened. */
	let reviewPostponed = $state(false);
	const path = $derived(i18n.route(page.url.pathname));
	const waiting = $derived(
		app.events.invites.length + app.family.requests.filter((r) => r.can_answer).length
	);
	const tabs = [
		{ href: '/', label: family_tree, icon: mdiFamilyTree },
		{ href: '/map', label: mapLabel, icon: mdiEarth },
		{ href: '/settings', label: settings, icon: mdiCog }
	];

	onMount(() => {
		// Later than the invalidation paraglide starts on mount, which would cancel a language switch.
		setTimeout(() => applyStoredSettings(data.settings ?? {}));
		void app.family.loadManaged();
		void app.events.loadInvites();
		void app.family.loadRequests();
	});
</script>

<div class="bg-base-200 flex h-dvh flex-col overflow-hidden">
	<main class="relative min-h-0 flex-1">
		{#key app.family.revision}
			{@render children()}
		{/key}
	</main>

	<nav
		aria-label={navigation()}
		class="bg-base-100 border-base-300 xl:rounded-box z-10 flex justify-around border-t pb-[env(safe-area-inset-bottom)] xl:absolute xl:top-2 xl:left-1/2 xl:-translate-x-1/2 xl:gap-1 xl:border-0 xl:p-1 xl:shadow"
	>
		{#each tabs as { href, label, icon } (href)}
			<a
				{href}
				aria-current={path === href ? 'page' : undefined}
				class="xl:rounded-field flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-4 text-xs whitespace-nowrap xl:min-h-9 xl:flex-row xl:gap-2 xl:px-3 xl:text-sm {path ===
				href
					? 'text-primary xl:bg-primary xl:text-primary-content font-bold'
					: 'hover:bg-base-200'}"
			>
				<Icon path={icon} />
				{label()}
			</a>
		{/each}
		<button
			type="button"
			class="hover:bg-base-200 xl:rounded-field flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 px-4 text-xs whitespace-nowrap xl:min-h-9 xl:flex-row xl:gap-2 xl:px-3 xl:text-sm"
			onclick={() => (app.showInvites = true)}
		>
			<span class="indicator">
				{#if waiting > 0}
					<span class="indicator-item badge badge-error badge-xs">{waiting}</span>
				{/if}
				<Icon path={mdiBell} />
			</span>
			{invites()}
		</button>
	</nav>
</div>

{#if app.profile}
	{#key app.profile.id}
		<PersonModal
			person={app.profile}
			loaded={app.profileLoaded}
			restricted={app.profileRestricted}
			onSaved={(saved) => {
				app.profile = { ...app.profile!, ...saved };
				const { first_name, middle_name, last_name, born, died, profile_picture } = saved;
				app.family.update(Number(app.profile.id), {
					first_name: first_name ?? undefined,
					middle_name: middle_name ?? undefined,
					last_name: last_name ?? undefined,
					born: born ?? undefined,
					died,
					profile_picture
				});
			}}
			closeModal={() => (app.profile = undefined)}
		/>
	{/key}
{/if}
{#if app.health.review && !reviewPostponed}
	<HealthReview onClose={() => (reviewPostponed = true)} />
{/if}
{#if app.showInvites}
	<InvitesDialog onClose={() => (app.showInvites = false)} />
{/if}
{#if app.event}
	{#key app.event.id}
		<EventDetails event={app.event} onClose={() => app.closeEvent()} />
	{/key}
{/if}
{#if app.editing}
	{#key app.editing}
		<EventEditor {...app.editing} onClose={() => (app.editing = undefined)} />
	{/key}
{/if}
