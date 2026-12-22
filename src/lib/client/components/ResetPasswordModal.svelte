<script lang="ts" generics="T extends object = Record<string, unknown>">
	import { enhance } from '$app/forms';
	import { useMessages } from '@pacha-cms/core/client';
	import { chakanaMessages } from '../../messages/index.js';
	import { Modal, Button } from 'viracocha';

	let {
		instance = {} as T,
		label,
		endpoint = '?/resetPassword',
		serverError = '',
		onCancel
	}: {
		instance?: T;
		label?: string;
		endpoint?: string;
		serverError?: string;
		onCancel?: () => void;
	} = $props();

	const t = useMessages(chakanaMessages);

	const values = $derived(instance as Record<string, unknown>);
	const accountEmail = $derived(String(values.email ?? ''));
	const fullName = $derived([values.firstName, values.lastName].filter(Boolean).join(' '));

	let sent = $state(false);
	let submitting = $state(false);
</script>

<Modal title={label ?? t('users.resetPassword')} onClose={onCancel}>
	{#if serverError}
		<div role="alert" class="alert alert-error mb-4">
			<span class="text-sm">{serverError}</span>
		</div>
	{/if}

	{#if sent}
		<div role="alert" class="alert alert-success">
			<span class="text-sm">{t('resetModal.sent', accountEmail)}</span>
		</div>
		<div class="flex justify-end pt-4">
			<Button variant="primary" onclick={() => onCancel?.()}>
				{t('resetModal.close')}
			</Button>
		</div>
	{:else}
		<p class="text-sm text-base-content/70">
			{t('resetModal.intro')}
			{#if fullName}<span class="font-medium">{fullName}</span>{/if}
			(<span class="font-medium">{accountEmail}</span>). {t('resetModal.outro')}
		</p>

		<form
			method="POST"
			action={endpoint}
			use:enhance={() => {
				submitting = true;
				return async ({ result, update }) => {
					if (result.type === 'success') sent = true;
					await update({ reset: false });
					submitting = false;
				};
			}}
		>
			<input type="hidden" name="id" value={String(values.id ?? '')} />

			<div class="flex justify-end gap-2 pt-4">
				<Button variant="ghost" onclick={() => onCancel?.()} disabled={submitting}>
					{t('password.cancel')}
				</Button>
				<Button type="submit" variant="primary" disabled={submitting}>
					{#if submitting}<span class="loading loading-spinner loading-xs"></span>{/if}
					{t('login.sendLink')}
				</Button>
			</div>
		</form>
	{/if}
</Modal>
