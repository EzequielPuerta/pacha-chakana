<script lang="ts">
	import { useMessages } from '@pacha-cms/core/client';
	import { chakanaMessages } from '../../messages/index.js';
	import { enhance } from '$app/forms';
	import { Button, Label, PasswordInput } from 'viracocha';

	let {
		form = null,
		title,
		loginHref = '/login'
	}: {
		form?: { error?: string; email?: string } | null;
		title?: string;
		loginHref?: string;
	} = $props();

	const t = useMessages(chakanaMessages);
</script>

<div class="flex items-center justify-center p-4">
	<div class="w-full max-w-sm bg-base-100 shadow-xl">
		<form method="POST" use:enhance class="card-body gap-4">
			<h4>{title ?? t('register.title')}</h4>
			{#if form?.error}
				<div role="alert" class="alert alert-error"><span>{form.error}</span></div>
			{/if}
			<Label text={t('register.firstName')} class="form-control w-full">
				<input
					name="firstName"
					autocomplete="given-name"
					required
					class="input input-bordered w-full"
				/>
			</Label>
			<Label text={t('register.lastName')} class="form-control w-full">
				<input
					name="lastName"
					autocomplete="family-name"
					required
					class="input input-bordered w-full"
				/>
			</Label>
			<Label text={t('login.email')} class="form-control w-full">
				<input
					name="email"
					type="email"
					autocomplete="username"
					required
					value={form?.email ?? ''}
					class="input input-bordered w-full"
				/>
			</Label>
			<Label text={t('login.password')} class="form-control w-full">
				<PasswordInput name="password" autocomplete="new-password" />
			</Label>
			<Button type="submit" variant="primary" class="mt-2">{t('register.submit')}</Button>
			<a class="link text-center text-sm" href={loginHref}>{t('register.haveAccount')}</a>
		</form>
	</div>
</div>
