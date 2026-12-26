<script lang="ts">
	import { close, create_person, managed_profiles } from '$lib/paraglide/messages';
	export let createProfile: (() => void) | undefined = undefined;
	export let onClose: () => void;
</script>

<div class="flex items-center justify-between p-2">
	<h3 class="text-lg font-bold">{managed_profiles()}</h3>
	<div class="space-x-2">
		{#if createProfile}
			<button class="btn btn-success btn-sm" on:click={createProfile}>
				{'+ ' + create_person()}
			</button>
		{/if}
		<button class="btn btn-error btn-sm" on:click={onClose}>
			{close()}
		</button>
	</div>
</div>
