<script lang="ts">
	import { onMount } from 'svelte';
	import { mdiBell, mdiCog, mdiEarth, mdiFamilyTree, mdiSilverwareForkKnife } from '@mdi/js';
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
		own_profile,
		recipes,
		settings
	} from '$lib/paraglide/messages';
	import PersonAvatar from '$lib/recipe/PersonAvatar.svelte';
	import PersonModal from '$lib/profile/Modal.svelte';
	import { applyStoredSettings } from '$lib/settings/applyStored';
	import logo from '../login/highresolution_icon_no_background_croped.png';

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
		{ href: '/recipes', label: recipes, icon: mdiSilverwareForkKnife },
		{ href: '/settings', label: settings, icon: mdiCog }
	];

	const isCurrent = (href: string) =>
		path === href || (href !== '/' && path.startsWith(`${href}/`));

	onMount(() => {
		// Later than the invalidation paraglide starts on mount, which would cancel a language switch.
		setTimeout(() => applyStoredSettings(data.settings ?? {}));
		void app.family.loadManaged();
		void app.events.loadInvites();
		void app.family.loadRequests();
	});
</script>

{#snippet bell()}
	<span class="indicator">
		{#if waiting > 0}
			<span class="indicator-item badge badge-error badge-xs">{waiting}</span>
		{/if}
		<Icon path={mdiBell} />
	</span>
{/snippet}

<div class="bg-base-200 flex h-dvh flex-col overflow-hidden print:h-auto print:overflow-visible">
	<header
		class="navbar bg-base-100 border-base-300 z-10 hidden min-h-14 gap-6 border-b px-4 py-0 lg:flex print:hidden"
	>
		<a href="/" class="flex items-center gap-2 font-semibold">
			<img src={logo} alt="" class="h-9 w-9 rounded-full bg-white object-contain p-0.5" />
			Generations Heritage
		</a>
		<nav aria-label={navigation()} class="flex flex-1 gap-1">
			{#each tabs as { href, label, icon } (href)}
				<a
					{href}
					aria-current={isCurrent(href) ? 'page' : undefined}
					class={['btn btn-sm h-9', isCurrent(href) ? 'btn-soft btn-primary' : 'btn-ghost']}
				>
					<Icon path={icon} />
					{label()}
				</a>
			{/each}
		</nav>
		<button type="button" class="btn btn-ghost btn-sm h-9" onclick={() => (app.showInvites = true)}>
			{@render bell()}
			{invites()}
		</button>
		<button
			type="button"
			class="btn btn-ghost btn-circle btn-sm h-9 w-9"
			aria-label={own_profile()}
			title={own_profile()}
			onclick={() => void app.openProfile(app.userId)}
		>
			<PersonAvatar person={app.family.person(app.userId)} size="h-8 w-8 text-xs" />
		</button>
	</header>

	<main class="relative min-h-0 flex-1">
		{#key app.family.revision}
			{@render children()}
		{/key}
	</main>

	<nav
		aria-label={navigation()}
		class="dock border-base-300 static! z-10 h-auto! shrink-0 border-t pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
	>
		{#each tabs as { href, label, icon } (href)}
			<a
				{href}
				aria-current={isCurrent(href) ? 'page' : undefined}
				class={['min-h-14', isCurrent(href) && 'dock-active text-primary font-semibold']}
			>
				<Icon path={icon} />
				<span class="dock-label">{label()}</span>
			</a>
		{/each}
		<button type="button" class="min-h-14" onclick={() => (app.showInvites = true)}>
			{@render bell()}
			<span class="dock-label">{invites()}</span>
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
