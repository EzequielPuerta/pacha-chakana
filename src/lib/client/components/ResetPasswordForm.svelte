<script lang="ts">
	import { useMessages } from '@pacha-cms/core/client';
	import { chakanaMessages } from '../../messages/index.js';
	import { enhance } from '$app/forms';
	import { Button, Label, PasswordInput } from 'viracocha';

	let {
		data,
		form = null,
		loginHref = '/login',
		title
	}: {
		/** What `chakana.routes.resetPassword.load` returned. */
		data: { token: string; valid: boolean; email: string | null };
		form?: { error?: string } | null;
		loginHref?: string;
		title?: string;
	} = $props();

	const t = useMessages(chakanaMessages);
</script>

<div class="flex items-center justify-center p-4">
	<div class="w-full max-w-sm bg-base-100 shadow-xl">
		<div class="card-body gap-4">
			<h4>{title ?? t('reset.title')}</h4>

			{#if !data.valid}
				<div role="alert" class="alert alert-error"><span>{t('reset.invalid')}</span></div>
				<a href={loginHref} class="btn btn-primary mt-2">{t('reset.backHome')}</a>
			{:else}
				{#if data.email}<p class="text-sm text-base-content/60">{data.email}</p>{/if}
				{#if form?.error}
					<div role="alert" class="alert alert-error"><span>{form.error}</span></div>
				{/if}

				<form method="POST" use:enhance class="flex flex-col gap-4">
					<input type="hidden" name="token" value={data.token} />
					<Label text={t('reset.newPassword')} class="form-control w-full">
						<PasswordInput name="newPassword" autocomplete="new-password" />
					</Label>
					<Label text={t('reset.repeatPassword')} class="form-control w-full">
						<PasswordInput name="repeatPassword" autocomplete="new-password" />
					</Label>
					<Button type="submit" variant="primary" class="mt-2">{t('reset.save')}</Button>
				</form>
			{/if}
		</div>
	</div>
</div>
