<script lang="ts">
	import { page } from '$app/state';
	import {
		account_deleted,
		sign_in,
		site_intro,
		title,
		family_tree,
		welcome,
		privacy_policy
	} from '$lib/paraglide/messages.js';
	import AuthLayout from './AuthLayout.svelte';
	import FamilyTree from './highresolution_icon_no_background_croped.png';
</script>

<svelte:head>
	<title>{title({ page: sign_in() })}</title>
</svelte:head>

<AuthLayout>
	<div class="card card-border border-base-300 bg-base-100 mx-auto w-full max-w-md shadow-sm">
		<div class="card-body items-center gap-4 p-8 text-center">
			{#if page.url.searchParams.has('deleted')}
				<div class="alert alert-success alert-soft w-full" role="status">{account_deleted()}</div>
			{/if}
			<img
				src={FamilyTree}
				alt={family_tree()}
				class="rounded-box h-40 w-auto bg-white p-1 lg:hidden"
			/>
			<h1 class="text-2xl font-bold text-balance">
				<span class="lg:hidden">{welcome()}</span><span class="max-lg:hidden">{sign_in()}</span>
			</h1>
			<p class="text-base-content/75 text-pretty lg:hidden">{site_intro()}</p>
			<a href="/login/google" class="btn btn-lg btn-block bg-base-100 mt-2 text-base">
				<svg
					aria-label="Google logo"
					width="16"
					height="16"
					xmlns="http://www.w3.org/2000/svg"
					viewBox="0 0 512 512"
					><g
						><path d="m0 0H512V512H0" fill="none"></path><path
							fill="#34a853"
							d="M153 292c30 82 118 95 171 60h62v48A192 192 0 0190 341"
						></path><path fill="#4285f4" d="m386 400a140 175 0 0053-179H260v74h102q-7 37-38 57"
						></path><path fill="#fbbc02" d="m90 341a208 200 0 010-171l63 49q-12 37 0 73"></path>
						<path fill="#ea4335" d="m153 219c22-69 116-109 179-50l55-54c-78-75-230-72-297 55"
						></path></g
					></svg
				>
				Google {sign_in()}
			</a>
		</div>
	</div>
	<p class="mt-6 text-center text-sm">
		<a class="link link-hover" href="/privacy">{privacy_policy()}</a>
	</p>
</AuthLayout>
