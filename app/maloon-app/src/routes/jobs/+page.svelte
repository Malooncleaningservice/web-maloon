<script lang="ts">
	import { tr, locale, statusText } from '$lib/i18n';
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { toast } from '$lib/stores/toast.svelte';

	let jobs = $state<Array<{id: string; clientName: string; clientId: string | null; client?: {id: string; name: string} | null; address: string; status: string; scheduledDate: string | null; total: number; isQuote: boolean; assignments?: Array<{worker: {firstName: string; lastName: string}}>}>>([]);
	let loading = $state(true);
	let totalJobs = $state(0);
	let hasMore = $state(false);
	let pageSize = $state(50);
	let showNewJob = $state(false);
	let newJob = $state({ clientId: '', clientName: '', phone: '', email: '', address: '', scheduledDate: '', notes: '', total: '', isRecurring: false, recurrencePattern: '', recurrenceEndDate: '' });
	let saving = $state(false);
	let filterDate = $state('');
	let filterStatus = $state('');
	let error = $state('');

	// Clients for the new job form picker
	let clients = $state<Array<{id: string; name: string; phone: string | null; email: string | null; address: string | null}>>([]);

	onMount(async () => {
		// Read filters from URL params so dashboard deep-links work.
		const params = new URLSearchParams(window.location.search);
		const statusParam = params.get('status');
		const dateParam = params.get('date');
		if (statusParam) filterStatus = statusParam;
		if (dateParam === 'today') {
			const d = new Date();
			filterDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
		} else if (dateParam) {
			filterDate = dateParam;
		}
		await Promise.all([loadJobs(), loadClients()]);
	});

	async function loadClients() {
		try {
			const res = await fetch('/api/clients');
			if (res.ok) clients = await res.json();
		} catch { /* ignore */ }
	}

	function onClientSelect(event: Event) {
		const select = event.target as HTMLSelectElement;
		const id = select.value;
		newJob.clientId = id;
		if (id) {
			const client = clients.find(c => c.id === id);
			if (client) {
				newJob.clientName = client.name;
				newJob.phone = client.phone || '';
				newJob.email = client.email || '';
				newJob.address = client.address || '';
			}
		}
	}

	async function loadJobs(reset = true) {
		if (reset) {
			jobs = [];
			loading = true;
		}
		error = '';
		try {
			let url = '/api/jobs';
			const params = new URLSearchParams();
			if (filterDate) params.set('date', filterDate);
			if (filterStatus) params.set('status', filterStatus);
			params.set('take', String(pageSize));
			if (!reset) params.set('skip', String(jobs.length));
			const qs = params.toString();
			if (qs) url += '?' + qs;

			const res = await fetch(url);
			if (res.ok) {
				const data = await res.json();
				const mapped = data.jobs.map((j: any) => ({
					...j,
					isQuote: !!j.quoteId,
					clientName: j.clientName ?? tr('Unknown'),
					address: j.address ?? '',
					total: j.total ?? j.quote?.total ?? undefined,
					assignments: j.assignments ?? [],
				}));
				jobs = reset ? mapped : [...jobs, ...mapped];
				totalJobs = data.total;
				hasMore = jobs.length < totalJobs;
			} else {
				error = tr('Failed to load jobs');
			}
		} catch {
			error = tr('Could not connect to server');
		} finally {
			loading = false;
		}
	}

	async function createJob() {
		saving = true;
		try {
			const res = await fetch('/api/jobs', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					clientId: newJob.clientId || undefined,
					clientName: newJob.clientName,
					clientPhone: newJob.phone || undefined,
					clientEmail: newJob.email || undefined,
					address: newJob.address,
					scheduledDate: newJob.scheduledDate ? new Date(newJob.scheduledDate).toISOString() : undefined,
					notes: newJob.notes || undefined,
					total: newJob.total ? parseFloat(newJob.total) : undefined,
					isRecurring: newJob.isRecurring,
					recurrencePattern: newJob.recurrencePattern || undefined,
					recurrenceEndDate: newJob.recurrenceEndDate || undefined,
				}),
			});
			if (!res.ok) throw new Error(await res.text());
			showNewJob = false;
			newJob = { clientId: '', clientName: '', phone: '', email: '', address: '', scheduledDate: '', notes: '', total: '', isRecurring: false, recurrencePattern: '', recurrenceEndDate: '' };
			await loadJobs();
			toast.success(tr('Job created.'));
		} catch (e) {
			console.error('Create job failed', e);
			toast.error(tr('Failed to create job.'));
		} finally {
			saving = false;
		}
	}

	function statusBadgeClass(s: string) {
		return `badge-status-${s}`;
	}

	function formatDate(dateStr: string) {
		return new Date(dateStr).toLocaleDateString(locale(), {
			month: 'short', day: 'numeric', year: 'numeric'
		});
	}
</script>

<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
	<h2 style="font-size: 1.3rem;">{tr('Jobs')}</h2>
	<button class="btn btn-primary" onclick={() => showNewJob = !showNewJob}>
		{showNewJob ? tr('Cancel') : tr('+ New Job')}
	</button>
</div>

<!-- Date & Status Filters -->
<div class="row mb-4" style="gap: 12px;">
	<div class="col" style="max-width: 200px;">
		<label for="filterDate" style="font-size: 0.85rem;">{tr('Filter by Date')}</label>
		<input id="filterDate" type="date" bind:value={filterDate} onchange={loadJobs} />
	</div>
	<div class="col" style="max-width: 200px;">
		<label for="filterStatus" style="font-size: 0.85rem;">{tr('Filter by Status')}</label>
		<select id="filterStatus" bind:value={filterStatus} onchange={loadJobs}>
			<option value="">{tr('All')}</option>
			<option value="pending">{tr('Pending')}</option>
			<option value="in_progress">{tr('In Progress')}</option>
			<option value="completed">{tr('Completed')}</option>
			<option value="cancelled">{tr('Cancelled')}</option>
		</select>
	</div>
	{#if filterDate || filterStatus}
		<div style="display: flex; align-items: flex-end;">
			<button class="btn btn-outline btn-sm" onclick={() => { filterDate = ''; filterStatus = ''; loadJobs(); }}>
				{tr('Clear Filters')}
			</button>
		</div>
	{/if}
</div>

<!-- New Job Form -->
{#if showNewJob}
	<div class="card">
		<h3 style="margin-bottom: 12px;">{tr('Create Job')}</h3>

		{#if clients.length > 0}
			<div class="mb-2">
				<label for="cjClient">{tr('Select Client (optional)')}</label>
				<select id="cjClient" value={newJob.clientId} onchange={onClientSelect}>
					<option value="">{tr('— Type manually below —')}</option>
					{#each clients as c}
						<option value={c.id}>{c.name}</option>
					{/each}
				</select>
			</div>
		{/if}

		<div class="row mb-2">
			<div class="col"><label for="cjName">{tr('Client / Business')}</label><input id="cjName" bind:value={newJob.clientName} /></div>
			<div class="col"><label for="cjPhone">{tr('Phone')}</label><input id="cjPhone" bind:value={newJob.phone} /></div>
		</div>
		<div class="mb-2"><label for="cjAddr">{tr('Address')}</label><input id="cjAddr" bind:value={newJob.address} /></div>
		<div class="row mb-2">
			<div class="col"><label for="cjEmail">{tr('Email')}</label><input id="cjEmail" type="email" bind:value={newJob.email} /></div>
			<div class="col"><label for="cjDate">{tr('Scheduled')}</label><input id="cjDate" type="datetime-local" bind:value={newJob.scheduledDate} /></div>
		</div>
		<div class="row mb-2">
			<div class="col"><label for="cjTotal">{tr('Total ($)')}</label><input id="cjTotal" type="number" step="0.01" min="0" placeholder="0.00" bind:value={newJob.total} /></div>
			<div class="col" style="display: flex; align-items: flex-end; gap: 8px;">
				<label style="display: flex; align-items: center; gap: 4px; cursor: pointer; font-size: 0.85rem;">
					<input type="checkbox" bind:checked={newJob.isRecurring} />
					{tr('Recurring')}
				</label>
			</div>
		</div>
		{#if newJob.isRecurring}
			<div class="row mb-2">
				<div class="col">
					<label for="cjPattern">{tr('Frequency')}</label>
					<select id="cjPattern" bind:value={newJob.recurrencePattern}>
						<option value="">{tr('— Select —')}</option>
						<option value="weekly">{tr('Weekly')}</option>
						<option value="biweekly">{tr('Biweekly')}</option>
						<option value="fourWeekly">{tr('Every 4 Weeks')}</option>
						<option value="monthly">{tr('Monthly')}</option>
					</select>
				</div>
				<div class="col"><label for="cjEndDate">{tr('End Date')}</label><input id="cjEndDate" type="date" bind:value={newJob.recurrenceEndDate} /></div>
			</div>
		{/if}
		<div class="mb-4"><label for="cjNotes">{tr('Notes')}</label><textarea id="cjNotes" bind:value={newJob.notes} rows="2"></textarea></div>
		<button class="btn btn-success" onclick={createJob} disabled={saving}>
			{saving ? tr('Creating...') : tr('Create Job')}
		</button>
	</div>
{/if}

<!-- Job List -->
{#if error}
	<div class="card" style="border-left: 3px solid var(--danger); margin-bottom: 16px;">
		<p style="color: var(--danger); font-weight: 600;">{error}</p>
		<button class="btn btn-outline btn-sm" style="margin-top: 4px;" onclick={loadJobs}>{tr('Retry')}</button>
	</div>
{/if}
{#if loading}
	<div class="card" style="text-align: center; padding: 40px;">
		<p class="text-secondary">{tr('Loading jobs...')}</p>
	</div>
{:else}
	{#each jobs as job}
		<a href="/jobs/{job.id}" style="text-decoration: none; color: inherit; display: block;">
			<div class="card" style="cursor: pointer;">
				<div style="display: flex; justify-content: space-between; align-items: flex-start;">
					<div style="flex: 1; min-width: 0;">
						<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px; flex-wrap: wrap;">
							<h3 style="font-size: 1rem; margin: 0;">{job.clientName}</h3>
							{#if job.clientId && job.client}
								<a href="/clients/{job.clientId}" class="text-secondary" style="font-size: 0.75rem; text-decoration: underline;" onclick={(e) => e.stopPropagation()}>
									{tr('(client)')}
								</a>
							{/if}
							{#if job.isQuote}
								<span class="badge badge-quote">{tr('QUOTE')}</span>
							{/if}
							<span class="badge {statusBadgeClass(job.status)}">
								{statusText(job.status)}
							</span>
						</div>
						<p class="text-secondary">{job.address}</p>
						{#if job.assignments?.length}
							<p class="text-secondary" style="font-size: 0.8rem;">
								👷 {job.assignments.map(a => `${a.worker.firstName} ${a.worker.lastName}`).join(', ')}
							</p>
						{/if}
					</div>
					<div style="text-align: right;">
						{#if job.total != null}
							<div class="fw-bold" style="font-size: 1.1rem;">${job.total.toFixed(2)}</div>
						{:else}
							<div class="fw-bold text-secondary" style="font-size: 1.1rem;">—</div>
						{/if}
						{#if job.scheduledDate}
							<span class="text-secondary">📅 {formatDate(job.scheduledDate)}</span>
						{/if}
					</div>
				</div>
			</div>
		</a>
	{/each}

	{#if jobs.length === 0}
		<div class="card" style="text-align: center; padding: 40px;">
			<p class="text-secondary" style="margin-bottom: 12px;">
				{#if filterDate || filterStatus}
					{tr('No jobs match the current filters.')}
				{:else}
					{tr('No jobs yet.')}
				{/if}
			</p>
			<div style="display: flex; gap: 8px; justify-content: center; flex-wrap: wrap;">
				{#if filterDate || filterStatus}
					<button class="btn btn-outline btn-sm" onclick={() => { filterDate = ''; filterStatus = ''; loadJobs(); }}>{tr('Clear Filters')}</button>
				{:else}
					<button class="btn btn-primary btn-sm" onclick={() => showNewJob = true}>{tr('+ Create a Job')}</button>
					<a href="/quotes" class="btn btn-outline btn-sm" style="text-decoration: none;">{tr('Start from a Quote')}</a>
				{/if}
			</div>
		</div>
	{/if}

	{#if hasMore}
		<div style="text-align: center; padding: 16px;">
			<button class="btn btn-outline" onclick={() => loadJobs(false)}>
				{tr('Load More ({n} remaining)', { n: totalJobs - jobs.length })}
			</button>
		</div>
	{:else if jobs.length > 0}
		<div style="text-align: center; padding: 16px;">
			<span class="text-secondary">{tr('Showing {shown} of {total} jobs', { shown: jobs.length, total: totalJobs })}</span>
		</div>
	{/if}
{/if}
