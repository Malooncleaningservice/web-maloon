<script lang="ts">
	let { data } = $props();

	const ACTIONS: Record<string, string> = {
		'job.create': 'Create job',
		'job.update': 'Update job',
		'job.assign': 'Assign worker',
		'quote.createDraft': 'Create draft quote',
		'service.create': 'Add service',
		'service.update': 'Update service',
	};
	const OUTCOMES: Record<string, { label: string; badge: string }> = {
		applied: { label: 'Done', badge: 'badge-complete' },
		rejected: { label: 'Refused', badge: 'badge-pending' },
		failed: { label: 'Failed', badge: 'badge-danger' },
	};

	function link(change: any): string | null {
		if (change.entityType === 'assignment') return change.after?.jobId ? `/jobs/${change.after.jobId}` : null;
		if (!change.entityId) return null;
		if (change.entityType === 'job') return `/jobs/${change.entityId}`;
		if (change.entityType === 'quote') return `/quotes?edit=${change.entityId}`;
		return change.entityType === 'service' ? '/line-items' : null;
	}

	function show(value: unknown): string {
		if (value === null || value === undefined || value === '') return 'none';
		return typeof value === 'object' ? JSON.stringify(value) : String(value);
	}

	const time = (value: string | Date) =>
		new Date(value).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
</script>

<h2 style="font-size: 1.3rem; margin-bottom: 4px;">Ada's changes</h2>
<p class="text-secondary" style="margin-bottom: 16px;">Everything Ada changed in Indigo or tried to, newest first.</p>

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
		{#if change.errorCode}<p class="text-secondary" style="margin-top: 6px;">Reason refused: {change.errorCode.replaceAll('_', ' ')}</p>{/if}
		{#if change.after}
			<ul style="margin: 8px 0 0 18px; font-size: 0.85rem; overflow-wrap: anywhere;">
				{#each Object.entries(change.after) as [field, value]}
					<li>{field}: {#if change.before}{show(change.before[field])} → {/if}{show(value)}</li>
				{/each}
			</ul>
		{/if}
		{#if href}<a {href} style="display: inline-block; margin-top: 8px; font-size: 0.85rem;">Open</a>{/if}
	</div>
{:else}
	<div class="card">Ada hasn't changed anything yet.</div>
{/each}

<div style="display: flex; gap: 8px;">
	{#if data.page > 1}<a class="btn btn-outline btn-sm" href="?page={data.page - 1}">← Newer</a>{/if}
	{#if data.hasMore}<a class="btn btn-outline btn-sm" href="?page={data.page + 1}">Older →</a>{/if}
</div>
