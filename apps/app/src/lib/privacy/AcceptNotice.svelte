<script lang="ts">
	import { accept_notice_label, read_privacy_notice } from '$lib/paraglide/messages';
</script>

<div class="flex flex-col gap-1">
	<label class="flex items-start gap-2 text-left text-sm">
		<input type="checkbox" name="accept_notice" class="checkbox checkbox-sm" required />
		<span>{accept_notice_label()}</span>
	</label>
	<a class="link text-sm" href="/privacy" target="_blank">{read_privacy_notice()}</a>
</div>
