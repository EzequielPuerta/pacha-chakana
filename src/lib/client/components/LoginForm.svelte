<script lang="ts">
	import { useMessages } from '@pacha-cms/core/client';
	import { chakanaMessages } from '../../messages/index.js';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { Button, Label, PasswordInput } from 'viracocha';

	let {
		form = null,
		title,
		forgotTitle,
		forgotSentText,
		submitText,
		forgotText,
		sendLinkText,
		backText,
		placeholder,
		registerHref
	}: {
		/** The `form` prop SvelteKit gives the page after an action. */
		form?: { error?: string; email?: string; sent?: boolean } | null;
		/** Every text is optional: it is in the language of the page unless you give it. */
		title?: string;
		forgotTitle?: string;
		forgotSentText?: string;
		submitText?: string;
		forgotText?: string;
		sendLinkText?: string;
		backText?: string;
		placeholder?: string;
		/** Shows a "create account" link when set (sites with open registration). */
		registerHref?: string;
	} = $props();

	const t = useMessages(chakanaMessages);

	let showForgot = $state(false);

	const redirectTo = $derived(page.url.searchParams.get('redirectTo'));
	const loginAction = $derived(
		redirectTo ? `?/login&redirectTo=${encodeURIComponent(redirectTo)}` : '?/login'
	);
</script>

<div class="flex min-h-[70vh] items-center justify-center p-4">
	<div class="w-full max-w-sm bg-base-100 shadow-xl">
		{#if !showForgot}
			<form method="POST" action={loginAction} use:enhance class="card-body gap-4">
				<h4>{title ?? t('login.title')}</h4>

				{#if form?.error}
					<div role="alert" class="alert alert-error"><span>{form.error}</span></div>
				{/if}

				<Label text={t('login.email')} class="form-control w-full">
					<input
						name="email"
						type="email"
						autocomplete="username"
						required
						value={form?.email ?? ''}
						class="input input-bordered w-full"
						placeholder={placeholder ?? t('login.placeholder')}
					/>
				</Label>
				<Label text={t('login.password')} class="form-control w-full">
					<PasswordInput name="password" autocomplete="current-password" />
				</Label>

				<Button type="submit" variant="primary" class="mt-2">
					{submitText ?? t('login.submit')}
				</Button>
				<Button onclick={() => (showForgot = true)}>{forgotText ?? t('login.forgot')}</Button>
				{#if registerHref}
					<a class="link text-center text-sm" href={registerHref}>{t('login.createAccount')}</a>
				{/if}
			</form>
		{:else}
			<form method="POST" action="?/forgotPassword" use:enhance class="card-body gap-4">
				<h4>{forgotTitle ?? t('login.forgotTitle')}</h4>

				{#if form?.sent}
					<div role="alert" class="alert alert-success">
						<span>{forgotSentText ?? t('login.forgotSent')}</span>
					</div>
				{:else if form?.error}
					<div role="alert" class="alert alert-error"><span>{form.error}</span></div>
				{/if}

				<Label text={t('login.email')} class="form-control w-full">
					<input
						name="email"
						type="email"
						autocomplete="username"
						required
						value={form?.email ?? ''}
						class="input input-bordered w-full"
						placeholder={placeholder ?? t('login.placeholder')}
					/>
				</Label>

				<Button type="submit" variant="primary" class="mt-2">
					{sendLinkText ?? t('login.sendLink')}
				</Button>
				<Button onclick={() => (showForgot = false)}>{backText ?? t('login.back')}</Button>
			</form>
		{/if}
	</div>
</div>
