<script lang="ts">
	import { back_to_login, load_failed, retry } from '$lib/paraglide/messages';
</script>

<main class="flex min-h-dvh flex-col items-center justify-center gap-4 p-4 text-center">
	<p>{load_failed()}</p>
	<div class="flex gap-2">
		<button type="button" class="btn btn-primary" onclick={() => location.reload()}>
			{retry()}
		</button>
		<a class="btn" href="/login">{back_to_login()}</a>
	</div>
</main>
