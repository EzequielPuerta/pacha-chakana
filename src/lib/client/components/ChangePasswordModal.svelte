<script lang="ts" generics="T extends object = Record<string, unknown>">
	import { enhance } from '$app/forms';
	import { useMessages } from '@pacha-cms/core/client';
	import { chakanaMessages } from '../../messages/index.js';
	import { Modal, Label, Button, PasswordInput } from 'viracocha';

	let {
		instance = {} as T,
		label,
		endpoint = '?/changePassword',
		serverError = '',
		onCancel,
		onSuccess
	}: {
		instance?: T;
		label?: string;
		endpoint?: string;
		serverError?: string;
		onCancel?: () => void;
		onSuccess?: () => void;
	} = $props();

	const t = useMessages(chakanaMessages);

	let fieldErrors = $state<Record<string, string>>({});

	const accountEmail = $derived(String((instance as Record<string, unknown>).email ?? ''));

	function validate(formData: FormData): Record<string, string> {
		const errs: Record<string, string> = {};
		const current = String(formData.get('currentPassword') ?? '').trim();
		const next = String(formData.get('newPassword') ?? '').trim();
		const repeat = String(formData.get('repeatPassword') ?? '').trim();
		if (!current) errs.currentPassword = t('password.currentRequired');
		if (!next) errs.newPassword = t('password.newRequired');
		if (!repeat) errs.repeatPassword = t('password.repeatRequired');
		if (next && repeat && next !== repeat) errs.repeatPassword = t('password.mismatch');
		return errs;
	}
</script>

<Modal title={label ?? t('users.changePassword')} onClose={onCancel}>
	<form
		method="POST"
		action={endpoint}
		class="flex flex-col gap-4"
		use:enhance={({ formData, cancel }) => {
			fieldErrors = {};
			const errs = validate(formData);
			if (Object.keys(errs).length > 0) {
				fieldErrors = errs;
				cancel();
				return;
			}
			return async ({ result, update }) => {
				if (result.type === 'success' || result.type === 'redirect') {
					onSuccess?.();
				}
				await update({ reset: false });
			};
		}}
	>
		{#if accountEmail}
			<p class="text-sm text-base-content/60">{accountEmail}</p>
		{/if}

		{#if serverError}
			<div role="alert" class="alert alert-error">
				<span class="text-sm">{serverError}</span>
			</div>
		{/if}

		<div class="flex flex-col gap-1">
			<Label text={t('password.current')} for="currentPassword" required={true} />
			<PasswordInput
				id="currentPassword"
				name="currentPassword"
				autocomplete="current-password"
				invalid={!!fieldErrors.currentPassword}
			/>
			{#if fieldErrors.currentPassword}
				<span class="text-error text-xs">{fieldErrors.currentPassword}</span>
			{/if}
		</div>

		<div class="flex flex-col gap-1">
			<Label text={t('reset.newPassword')} for="newPassword" required={true} />
			<PasswordInput
				id="newPassword"
				name="newPassword"
				autocomplete="new-password"
				invalid={!!fieldErrors.newPassword}
			/>
			{#if fieldErrors.newPassword}
				<span class="text-error text-xs">{fieldErrors.newPassword}</span>
			{/if}
		</div>

		<div class="flex flex-col gap-1">
			<Label text={t('reset.repeatPassword')} for="repeatPassword" required={true} />
			<PasswordInput
				id="repeatPassword"
				name="repeatPassword"
				autocomplete="new-password"
				invalid={!!fieldErrors.repeatPassword}
			/>
			{#if fieldErrors.repeatPassword}
				<span class="text-error text-xs">{fieldErrors.repeatPassword}</span>
			{/if}
		</div>

		<div class="flex justify-end gap-2 pt-2">
			<Button variant="ghost" onclick={() => onCancel?.()}>
				{t('password.cancel')}
			</Button>
			<Button type="submit" variant="primary">
				{t('password.save')}
			</Button>
		</div>
	</form>
</Modal>
