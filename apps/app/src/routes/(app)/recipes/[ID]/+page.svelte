<script lang="ts">
	import { page } from '$app/state';
	import RecipeDetails from '$lib/recipe/RecipeDetails.svelte';
</script>

<!-- A variation opens on the same route, but is another recipe. -->
{#key page.params.ID}
	<RecipeDetails id={Number(page.params.ID)} />
{/key}
