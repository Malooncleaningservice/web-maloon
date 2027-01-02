<script lang="ts">
	import { tr, locale, statusText } from '$lib/i18n';
	let { data } = $props();

	const ACTIONS: Record<string, string> = {
		'job.create': tr('Create job'),
		'job.update': tr('Update job'),
		'job.assign': tr('Assign worker'),
		'quote.createDraft': tr('Create draft quote'),
		'service.create': tr('Add service'),
		'service.update': tr('Update service'),
	};
	const OUTCOMES: Record<string, { label: string; badge: string }> = {
		applied: { label: tr('Done'), badge: 'badge-complete' },
		rejected: { label: tr('Refused'), badge: 'badge-pending' },
		failed: { label: tr('Failed'), badge: 'badge-danger' },
	};

	const FIELDS: Record<string, string> = {
		client: tr('Client'), clientName: tr('Client'), address: tr('Address'), scheduledDate: tr('Date'),
		status: tr('Status'), total: tr('Total'), notes: tr('Notes'), jobId: tr('Job'), workerId: tr('Worker'),
		name: tr('Name'), description: tr('Description'), price: tr('Price'), priceBySize: tr('Price by size'),
		active: tr('Active service'), squareFootage: tr('Square footage'), ratePerSqFt: tr('Rate per square foot'),
		workerCount: tr('Workers'), lineItems: tr('Services'), addons: tr('Add-ons'),
	};
	// The log keeps a short code for why a change was refused.
	const REFUSALS: Record<string, string> = {
		already_assigned: tr('The worker is already on this job'),
		duplicate: tr('The price list already has that service'),
		idempotency_conflict: tr('The approval was already used for another change'),
		internal: tr('Indigo had a problem'),
		invalid_transition: tr("The job's status does not allow it"),
		not_available: tr('The worker is not available'),
		not_found: tr('The record was not found'),
		schedule_conflict: tr('The worker has another job at that time'),
		stale: tr('The record had changed since Ada read it'),
		unknown_field: tr('Indigo does not accept one of the fields'),
		validation: tr('Something in the request was not valid'),
	};

	function link(change: any): string | null {
		if (change.entityType === 'assignment') return change.after?.jobId ? `/jobs/${change.after.jobId}` : null;
		if (!change.entityId) return null;
		if (change.entityType === 'job') return `/jobs/${change.entityId}`;
		if (change.entityType === 'quote') return `/quotes?edit=${change.entityId}`;
		return change.entityType === 'service' ? '/line-items' : null;
	}

	function show(field: string, value: unknown): string {
		if (value === null || value === undefined || value === '') return tr('none');
		if (field === 'status') return statusText(String(value));
		if (typeof value === 'boolean') return value ? tr('Yes') : tr('No');
		if (Array.isArray(value)) return value.map((item) => show('', item)).join(', ') || tr('none');
		if (typeof value !== 'object') return String(value);
		const item = value as Record<string, any>;
		if (field === 'priceBySize') return `${tr('Small')} ${item.small}, ${tr('Medium')} ${item.medium}, ${tr('Large')} ${item.large}`;
		if (typeof item.name === 'string') {
			const count = item.quantity > 1 ? `${item.quantity} × ` : '';
			return item.price === undefined ? item.name : `${count}${item.name} ($${item.price})`;
		}
		return JSON.stringify(value);
	}

	const time = (value: string | Date) =>
		new Date(value).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
</script>

<h2 style="font-size: 1.3rem; margin-bottom: 4px;">{tr("Ada's changes")}</h2>
<p class="text-secondary" style="margin-bottom: 16px;">{tr('Everything Ada changed in Indigo or tried to, newest first.')}</p>

{#each data.changes as change (change.id)}
	{@const outcome = OUTCOMES[change.outcome] ?? { label: change.outcome, badge: '' }}
	{@const href = link(change)}
	<div class="card" style="margin-bottom: 12px;">
		<div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center;">
			<strong>{ACTIONS[change.action] ?? change.action}</strong>
			<span class="badge {outcome.badge}">{outcome.label}</span>
			<span class="text-secondary" style="margin-left: auto; font-size: 0.85rem;">{time(change.createdAt)}</span>
		</div>
		{#if change.reason}<p style="margin-top: 6px; overflow-wrap: anywhere;">{change.reason}</p>{/if}
		{#if change.errorCode}<p class="text-secondary" style="margin-top: 6px;">{tr('Reason refused:')} {REFUSALS[change.errorCode] ?? change.errorCode}</p>{/if}
		{#if change.after}
			<ul style="margin: 8px 0 0 18px; font-size: 0.85rem; overflow-wrap: anywhere;">
				{#each Object.entries(change.after) as [field, value]}
					<li>{FIELDS[field] ?? field}: {#if change.before}{show(field, change.before[field])} → {/if}{show(field, value)}</li>
				{/each}
			</ul>
		{/if}
		{#if href}<a {href} style="display: inline-block; margin-top: 8px; font-size: 0.85rem;">{tr('Open')}</a>{/if}
	</div>
{:else}
	<div class="card">{tr("Ada hasn't changed anything yet.")}</div>
{/each}

<div style="display: flex; gap: 8px;">
	{#if data.page > 1}<a class="btn btn-outline btn-sm" href="?page={data.page - 1}">{tr('← Newer')}</a>{/if}
	{#if data.hasMore}<a class="btn btn-outline btn-sm" href="?page={data.page + 1}">{tr('Older →')}</a>{/if}
</div>
