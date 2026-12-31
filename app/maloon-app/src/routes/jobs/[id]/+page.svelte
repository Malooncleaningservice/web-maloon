<script lang="ts">
	import { tr, locale, statusText } from '$lib/i18n';
 	import { page } from '$app/stores';
 	import { goto } from '$app/navigation';
 	import { onMount } from 'svelte';
 	import { toast } from '$lib/stores/toast.svelte';
 	import { confirmAction } from '$lib/stores/confirm.svelte';
 	import Modal from '$lib/components/Modal.svelte';
	import PhotoViewer, { type PhotoView } from '$lib/components/PhotoViewer.svelte';

	let jobId = $state('');
	let job = $state<{
		id?: string; quoteId?: string; clientId?: string; client?: {id: string; name: string} | null;
		clientName?: string; address?: string; status?: string; scheduledDate?: string | null;
		total?: number; notes?: string;
		isRecurring?: boolean; recurrencePattern?: string; recurrenceEndDate?: string | null;
		recurringTemplateId?: string | null;
		assignments?: Array<{id: string; worker: {id: string; firstName: string; lastName: string}}>;
	}>({});
	let sections = $state<Array<{id: string; name: string; sortOrder: number; expanded: boolean; tasks: Array<{id: string; description: string; sortOrder: number; completed: boolean; requiredPhoto: boolean; photos?: PhotoView[]}>}>>([]);
	let startWithTasks = $state<Array<{id: string; description: string; completed: boolean}>>([]);
	let loading = $state(true);
	let uploadingPhotoForTask = $state<string | null>(null);
	let viewingPhoto = $state<PhotoView | null>(null);
	let statusUpdating = $state(false);

	// Worker assignment state
	let allWorkers = $state<Array<{id: string; firstName: string; lastName: string; status: string}>>([]);
	let assignments = $state<Array<{id: string; worker: {id: string; firstName: string; lastName: string}}>>([]);
	let assigningWorkerId = $state('');
	let assignSaving = $state(false);
	let showAssignPanel = $state(false);

	// Edit job fields
	let showEditPanel = $state(false);
	let editTotal = $state(0);
	let editScheduled = $state('');
	let editAddress = $state('');
	let editNotes = $state('');
	let editWarnings = $state<string[]>([]);
	let editIsRecurring = $state(false);
	let editRecurrencePattern = $state('');
	let editRecurrenceEndDate = $state('');
	let editSaving = $state(false);

	// Recurring generation
	let generating = $state(false);
	let generateMessage = $state('');
	let generated = $state(false);

	let newSectionName = $state('');
	let newTaskDesc = $state('');
	let newTaskRequiredPhoto = $state(false);
	let addingTaskToSection = $state<string | null>(null);

	// --- Tabs ---
	let activeTab = $state<'overview' | 'checklist'>('overview');
	let totalTaskCount = $derived(
		startWithTasks.length + sections.reduce((sum, s) => sum + s.tasks.length, 0)
	);
	let completedTaskCount = $derived(
		startWithTasks.filter((t) => t.completed).length +
			sections.reduce((sum, s) => sum + completedCount(s), 0)
	);

	onMount(async () => {
		jobId = $page.params.id;
		await loadJob();
		await loadWorkers();
	});

	async function loadJob() {
		loading = true;
		try {
			const res = await fetch(`/api/jobs/${jobId}`);
			const data = await res.json();
			job = data;
			assignments = data.assignments ?? [];
			sections = (data.sections ?? []).map((s: any) => ({
				...s,
				expanded: false,
				tasks: (s.tasks ?? []).map((t: any) => ({ ...t, completed: t.completed ?? false, photos: t.photos ?? [] })),
			}));
			startWithTasks = (data.startWithTasks ?? []).map((sw: any) => ({ ...sw, completed: sw.completed ?? false }));
		} catch (e) {
			console.error('Failed to load job', e);
		} finally {
			loading = false;
		}
	}

	async function loadWorkers() {
		try {
			const res = await fetch('/api/workers');
			const data = await res.json();
			allWorkers = data.filter((w: any) => w.status === 'active');
		} catch (e) { /* ignore */ }
	}

	// --- Status management ---
	let deleting = $state(false);
	async function deleteJob() {
		const ok = await confirmAction({
			title: tr('Delete this job?'),
			description: tr('This permanently removes the job for "{name}", including its sections, tasks, and photos. This cannot be undone.', { name: job.clientName || tr('this client') }),
			confirmText: tr('Delete Job'),
			danger: true,
		});
		if (!ok) return;
		deleting = true;
		try {
			const res = await fetch(`/api/jobs/${jobId}`, { method: 'DELETE' });
			if (!res.ok) {
				const data = await res.json().catch(() => ({}));
				throw new Error(data.error || tr('Delete failed'));
			}
			toast.success(tr('Job deleted.'));
			goto('/jobs');
		} catch (e) {
			console.error('Delete job failed', e);
			toast.error(e instanceof Error ? e.message : tr('Failed to delete job.'));
		} finally {
			deleting = false;
		}
	}

	async function updateStatus(newStatus: string) {
		if (newStatus === 'cancelled') {
			const ok = await confirmAction({
				title: tr('Cancel this job?'),
				description: tr('The assigned worker(s) will no longer see this job on their schedule.'),
				confirmText: tr('Cancel Job'),
				danger: true
			});
			if (!ok) return;
		}
		if (newStatus === 'pending' && job.status === 'cancelled') {
			const ok = await confirmAction({
				title: tr('Reopen this job?'),
				description: tr('It will move back to pending and become visible to assigned workers again.'),
				confirmText: tr('Reopen')
			});
			if (!ok) return;
		}
		statusUpdating = true;
		try {
			const res = await fetch(`/api/jobs/${jobId}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ status: newStatus }),
			});
			if (!res.ok) throw new Error(await res.text());
			job = { ...job, status: newStatus };
		} catch (e) {
			console.error('Status update failed', e);
			toast.error(tr('Failed to update status.'));
		} finally {
			statusUpdating = false;
		}
	}

	// --- Worker assignment ---
	async function assignWorker() {
		if (!assigningWorkerId) return;
		assignSaving = true;
		try {
			const res = await fetch(`/api/jobs/${jobId}/assign`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ workerId: assigningWorkerId }),
			});
			if (res.status === 409) {
				const data = await res.json();
				toast.error(data.error || tr('Worker could not be assigned.'));
				return;
			}
			if (!res.ok) throw new Error(await res.text());
			assigningWorkerId = '';
			await loadJob();
		} catch (e) {
			console.error('Assignment failed', e);
			toast.error(tr('Failed to assign worker.'));
		} finally {
			assignSaving = false;
		}
	}

	async function removeAssignment(assignmentId: string) {
		try {
			const res = await fetch(`/api/jobs/${jobId}/assign`, {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ assignmentId }),
			});
			if (!res.ok) throw new Error(await res.text());
			await loadJob();
		} catch (e) {
			console.error('Failed to remove assignment', e);
			toast.error(tr('Failed to remove worker.'));
		}
	}

	// --- Job editing ---
	/** Value for a datetime-local input, in the viewer's time zone. */
	function toInputValue(iso?: string | null) {
		if (!iso) return '';
		const d = new Date(iso);
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
	}

	function formatScheduled(iso: string) {
		return new Date(iso).toLocaleString(locale(), {
			weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
		});
	}

	function openEdit() {
		editTotal = job.total ?? 0;
		editScheduled = toInputValue(job.scheduledDate);
		editAddress = job.address ?? '';
		editNotes = job.notes ?? '';
		editIsRecurring = job.isRecurring ?? false;
		editRecurrencePattern = job.recurrencePattern ?? '';
		editRecurrenceEndDate = job.recurrenceEndDate?.slice(0, 10) ?? '';
		showEditPanel = true;
	}

	async function saveEdit() {
		if (!editAddress.trim() && job.address) {
			toast.error(tr('Address is required.'));
			return;
		}
		editSaving = true;
		editWarnings = [];
		try {
			// Send these only when changed: a new address is looked up on the map
			// again, and a new date moves the assigned workers.
			const changes: Record<string, unknown> = {};
			if (editScheduled !== toInputValue(job.scheduledDate)) {
				changes.scheduledDate = editScheduled ? new Date(editScheduled).toISOString() : null;
			}
			if (editAddress.trim() !== (job.address ?? '')) changes.address = editAddress.trim();
			if (editNotes !== (job.notes ?? '')) changes.notes = editNotes.trim() || null;

			const res = await fetch(`/api/jobs/${jobId}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					...changes,
					total: editTotal,
					isRecurring: editIsRecurring,
					recurrencePattern: editRecurrencePattern || null,
					recurrenceEndDate: editRecurrenceEndDate || null,
				}),
			});
			if (res.ok) {
				const saved = await res.json().catch(() => ({}));
				editWarnings = Array.isArray(saved.warnings) ? saved.warnings : [];
				showEditPanel = false;
				await loadJob();
				toast.success(tr('Job details saved.'));
			} else {
				const err = await res.json();
				toast.error(err.error || tr('Failed to save'));
			}
		} catch (e) {
			console.error(e);
			toast.error(tr('Failed to save job details.'));
		} finally {
			editSaving = false;
		}
	}

	async function generateRecurring() {
		generating = true;
		generateMessage = '';
		generated = false;
		try {
			const res = await fetch(`/api/jobs/${jobId}/generate-recurring`, { method: 'POST' });
			const data = await res.json();
			if (res.ok) {
				generateMessage = tr('Generated {n} job instances.', { n: data.generated });
				generated = true;
				await loadJob();
			} else {
				generateMessage = data.error || tr('Generation failed');
			}
		} catch (e) {
			generateMessage = tr('Failed to generate recurring jobs');
		}
		generating = false;
	}

	function unassignedWorkers() {
		const assignedIds = new Set(assignments.map(a => a.worker.id));
		return allWorkers.filter(w => !assignedIds.has(w.id));
	}

	// --- Section / task management ---
	async function addSection() {
		if (!newSectionName.trim()) return;
		try {
			const res = await fetch(`/api/jobs/${jobId}/sections`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: newSectionName }),
			});
			const sec = await res.json();
			sections = [...sections, { ...sec, expanded: true, tasks: [] }];
			newSectionName = '';
		} catch (e) { console.error(e); }
	}

	// --- Section rename (inline) ---
	let renamingSectionId = $state<string | null>(null);
	let renameValue = $state('');
	function startRenameSection(section: { id: string; name: string }) {
		renamingSectionId = section.id;
		renameValue = section.name;
	}
	async function saveRenameSection(sectionId: string) {
		const name = renameValue.trim();
		if (!name) { renamingSectionId = null; return; }
		try {
			await fetch(`/api/jobs/${jobId}/sections`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ sections: [{ id: sectionId, name }] }),
			});
			sections = sections.map(s => s.id === sectionId ? { ...s, name } : s);
		} catch (e) {
			console.error('Rename section failed', e);
			toast.error(tr('Failed to rename section.'));
		} finally {
			renamingSectionId = null;
		}
	}

	async function addTask(sectionId: string) {
		if (!newTaskDesc.trim()) return;
		try {
			const res = await fetch(`/api/sections/${sectionId}/tasks`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ description: newTaskDesc, requiredPhoto: newTaskRequiredPhoto }),
			});
			const task = await res.json();
			sections = sections.map(s => {
				if (s.id === sectionId) return { ...s, tasks: [...s.tasks, { ...task, completed: false, photos: [] }] };
				return s;
			});
			newTaskDesc = '';
			newTaskRequiredPhoto = false;
			addingTaskToSection = null;
		} catch (e) { console.error(e); }
	}

	async function toggleTask(sectionId: string, taskId: string, completed: boolean) {
		const prevSections = sections.map(s => ({...s, tasks: s.tasks.map(t => ({...t}))}));
		sections = sections.map(s => {
			if (s.id === sectionId) return { ...s, tasks: s.tasks.map(t => t.id === taskId ? { ...t, completed } : t) };
			return s;
		});
		try {
			await fetch(`/api/sections/${sectionId}/tasks`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ taskId, completed }),
			});
		} catch (e) {
			sections = prevSections;
			console.error(e);
		}
	}

	async function toggleRequiredPhoto(sectionId: string, taskId: string, requiredPhoto: boolean) {
		const prevSections = sections.map(s => ({...s, tasks: s.tasks.map(t => ({...t}))}));
		sections = sections.map(s => {
			if (s.id === sectionId) return { ...s, tasks: s.tasks.map(t => t.id === taskId ? { ...t, requiredPhoto } : t) };
			return s;
		});
		try {
			await fetch(`/api/sections/${sectionId}/tasks`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ taskId, requiredPhoto }),
			});
		} catch (e) {
			sections = prevSections;
			console.error(e);
		}
	}

	async function addStartWithTask() {
		if (!newTaskDesc.trim()) return;
		try {
			const res = await fetch(`/api/jobs/${jobId}/start-with`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ description: newTaskDesc }),
			});
			const task = await res.json();
			startWithTasks = [...startWithTasks, { ...task, completed: false }];
			newTaskDesc = '';
		} catch (e) { console.error(e); }
	}

	async function toggleStartWith(taskId: string, completed: boolean) {
		const prevTasks = startWithTasks.map(t => ({...t}));
		startWithTasks = startWithTasks.map(t => t.id === taskId ? { ...t, completed } : t);
		try {
			await fetch(`/api/jobs/${jobId}/start-with`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ taskId, completed }),
			});
		} catch (e) {
			startWithTasks = prevTasks;
			console.error(e);
		}
	}

	async function uploadTaskPhoto(sectionId: string, taskId: string, file: File) {
		uploadingPhotoForTask = taskId;
		try {
			const formData = new FormData();
			formData.append('file', file);
			const uploadRes = await fetch(`/api/upload?type=task-photo&taskId=${taskId}`, {
				method: 'POST',
				body: formData,
			});
			if (!uploadRes.ok) throw new Error(await uploadRes.text());
			await loadJob();
		} catch (e) {
			console.error('Photo upload failed', e);
			toast.error(tr('Failed to upload photo.'));
		} finally {
			uploadingPhotoForTask = null;
		}
	}

	function handlePhotoFile(sectionId: string, taskId: string, event: Event) {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];
		if (file) {
			uploadTaskPhoto(sectionId, taskId, file);
		}
		input.value = '';
	}

	function completedCount(section: { tasks: Array<{completed: boolean}> }) {
		return section.tasks.filter((t) => t.completed).length;
	}

	// Merge an updated photo (e.g. new comment) back into the in-memory sections.
	function updatePhotoInSections(updated: PhotoView) {
		sections = sections.map((s) => ({
			...s,
			tasks: s.tasks.map((t) => ({
				...t,
				photos: (t.photos ?? []).map((p) => (p.id === updated.id ? { ...p, ...updated } : p)),
			})),
		}));
	}

	function handlePhotoSaved(updated: PhotoView) {
		updatePhotoInSections(updated);
		viewingPhoto = { ...viewingPhoto, ...updated };
	}
</script>

<a href="/jobs" style="color: var(--primary); text-decoration: none; font-size: 0.9rem; margin-bottom: 12px; display: inline-block;">
	{tr('← Back to Jobs')}
</a>

<PhotoViewer
	photo={viewingPhoto}
	canEditComment={true}
	onClose={() => (viewingPhoto = null)}
	onSaved={handlePhotoSaved}
/>

{#if loading}
	<div class="card" style="text-align: center; padding: 40px;">
		<p class="text-secondary">{tr('Loading job...')}</p>
	</div>
{:else}
	<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; flex-wrap: wrap; gap: 8px;">
		<div>
			<h2 style="font-size: 1.3rem; margin: 0;">
				{job.clientName ?? tr('Job')} — {job.address ?? tr('No address')}
				{#if job.clientId && job.client}
					<a href="/clients/{job.clientId}" style="font-size: 0.8rem; color: var(--primary); text-decoration: underline; margin-left: 8px;">{tr('view client')}</a>
				{/if}
			</h2>
		</div>
		<div style="display: flex; align-items: center; gap: 8px;">
			{#if job.quoteId}
				<span class="badge badge-quote">{tr('FROM QUOTE')}</span>
			{/if}
			{#if job.isRecurring}
				<span class="badge badge-info">🔁 {tr('Recurring')} {tr(({ weekly: tr('Weekly'), biweekly: tr('Biweekly'), fourWeekly: tr('Every 4 Weeks'), monthly: tr('Monthly') } as Record<string, string>)[job.recurrencePattern ?? ''] ?? '')}</span>
			{/if}
			{#if job.recurringTemplateId}
				<span class="badge badge-pending">{tr('📋 Generated')}</span>
			{/if}
			{#if job.status}
				<span class="badge badge-{job.status === 'completed' ? 'complete' : job.status === 'in_progress' ? 'active' : 'pending'}">
					{statusText(job.status)}
				</span>
			{/if}
		</div>
	</div>

	<!-- Tabs -->
	<div class="tab-bar">
		<button class="tab-btn" class:active={activeTab === 'overview'} onclick={() => activeTab = 'overview'}>
			{tr('Overview')}
		</button>
		<button class="tab-btn" class:active={activeTab === 'checklist'} onclick={() => activeTab = 'checklist'}>
			{tr('Checklist')}{#if totalTaskCount > 0} <span class="text-secondary">({completedTaskCount}/{totalTaskCount})</span>{/if}
		</button>
	</div>

	{#if activeTab === 'overview'}
		<!-- Status & Assignment Row -->
		<div class="row mb-4" style="gap: 12px; flex-wrap: wrap;">
			<!-- Status Buttons -->
			<div style="display: flex; gap: 6px; align-items: center;">
				{#if job.status === 'pending'}
					<button class="btn btn-primary btn-sm" onclick={() => updateStatus('in_progress')} disabled={statusUpdating}>
						{tr('▶ Start Job')}
					</button>
				{/if}
				{#if job.status === 'in_progress'}
					<button class="btn btn-success btn-sm" onclick={() => updateStatus('completed')} disabled={statusUpdating}>
						{tr('✅ Mark Complete')}
					</button>
				{/if}
				{#if job.status !== 'completed' && job.status !== 'cancelled'}
					<button class="btn btn-outline btn-sm" onclick={() => updateStatus('cancelled')} disabled={statusUpdating}>
						{tr('✕ Cancel')}
					</button>
				{/if}
				{#if job.status === 'cancelled'}
					<button class="btn btn-outline btn-sm" onclick={() => updateStatus('pending')} disabled={statusUpdating}>
						{tr('↩ Reopen')}
					</button>
				{/if}
			</div>

			<!-- Worker Assignments -->
			<div style="display: flex; gap: 8px; align-items: center; margin-left: auto;">
				{#if assignments.length > 0}
					<span class="text-secondary" style="font-size: 0.85rem;">
						👷 {assignments.map(a => `${a.worker.firstName} ${a.worker.lastName}`).join(', ')}
					</span>
				{/if}
				<button class="btn btn-outline btn-sm" onclick={() => showAssignPanel = true}>
					{tr('Manage Workers')}
				</button>
			</div>
		</div>

		<!-- Job Edit & Recurrence Panel -->
		<div style="display: flex; gap: 8px; align-items: center; margin-bottom: 8px; flex-wrap: wrap;">
			<span class={job.scheduledDate ? '' : 'text-secondary'} style="font-size: 0.9rem;">
				📅 {job.scheduledDate ? formatScheduled(job.scheduledDate) : tr('Not scheduled')}
			</span>
			{#if job.total != null && job.total > 0}
				<span class="fw-bold" style="font-size: 1rem;">${job.total.toFixed(2)}</span>
			{/if}
			<button class="btn btn-outline btn-sm" onclick={openEdit}>{tr('✎ Edit Details')}</button>
			{#if job.isRecurring}
				<button class="btn btn-primary btn-sm" onclick={generateRecurring} disabled={generating}>
					{generating ? tr('Generating...') : tr('🔄 Generate Instances')}
				</button>
			{/if}
		</div>
		{#each editWarnings as warning}
			<div class="card card-tint-warn" style="margin-bottom: 12px; padding: 8px 12px;">
				<p style="font-size: 0.85rem;">⚠ {warning}</p>
			</div>
		{/each}
		{#if generateMessage}
			<div class="card {generated ? 'card-tint-success' : 'card-tint-warn'}" style="margin-bottom: 12px; padding: 8px 12px;">
				<p style="font-size: 0.85rem;">{generateMessage}</p>
			</div>
		{/if}

		<!-- Notes (if present) -->
		{#if job.notes}
			<div class="card card-tint-warn">
				<span class="text-secondary" style="font-size: 0.8rem;">{tr('Job Notes')}</span>
				<p style="white-space: pre-wrap; margin-top: 4px;">{job.notes}</p>
			</div>
		{/if}

		<!-- Danger zone -->
		<div class="card" style="border: 1px solid var(--danger);">
			<h3 style="font-size: 0.95rem; margin-bottom: 6px; color: var(--danger);">{tr('⚠️ Delete Job')}</h3>
			<p class="text-secondary" style="font-size: 0.85rem; margin-bottom: 10px;">
				{tr('Permanently removes this job and all its tasks/photos. Consider cancelling instead if you want to keep the record.')}
			</p>
			<button class="btn btn-danger btn-sm" onclick={deleteJob} disabled={deleting}>
				{deleting ? tr('Deleting...') : tr('🗑 Delete Job')}
			</button>
		</div>
	{:else}
		<!-- Start With Tasks -->
		<div class="card">
			<h3 style="font-size: 1rem; margin-bottom: 8px;">{tr('⚡ Start With (Prep Tasks)')}</h3>
			{#each startWithTasks as task}
				<div class="task-row">
					<input id="sw-{task.id}" type="checkbox" checked={task.completed} onchange={(e) => toggleStartWith(task.id, e.currentTarget.checked)} />
					<label for="sw-{task.id}" class="task-desc" style="text-decoration: {task.completed ? 'line-through' : 'none'}; color: {task.completed ? 'var(--text-secondary)' : 'var(--text)'}; cursor: pointer;">
						{task.description}
					</label>
				</div>
			{/each}
			<div class="row mt-2">
				<div class="col"><input placeholder={tr('Add prep task...')} bind:value={newTaskDesc} onkeydown={(e) => e.key === 'Enter' && addStartWithTask()} /></div>
				<button class="btn btn-primary btn-sm" onclick={addStartWithTask}>{tr('+ Add')}</button>
			</div>
		</div>

		<!-- Sections -->
		{#each sections as section}
			<details class="section-card" open={section.expanded}>
				<summary>
					<span class="section-name-wrap">
						{#if renamingSectionId === section.id}
							<!-- svelte-ignore a11y_autofocus -->
							<input
								class="section-rename-input"
								bind:value={renameValue}
								onkeydown={(e) => {
									if (e.key === 'Enter') saveRenameSection(section.id);
									else if (e.key === 'Escape') renamingSectionId = null;
								}}
								onblur={() => saveRenameSection(section.id)}
								onclick={(e) => e.stopPropagation()}
								autofocus
							/>
						{:else}
							<!-- svelte-ignore a11y_no_static_element_interactions -->
							<!-- svelte-ignore a11y_click_events_have_key_events -->
							<button type="button" class="section-name" onclick={(e) => { e.stopPropagation(); startRenameSection(section); }} title={tr('Click to rename')}>{section.name}</button>
						{/if}
					</span>
					<span class="text-secondary">{completedCount(section)}/{section.tasks.length} {tr('done')}</span>
				</summary>
				<div class="section-body">
					{#each section.tasks as task}
						<div class="task-row" style="flex-wrap: wrap;">
							<div style="display: flex; align-items: center; gap: 8px; flex: 1; min-width: 200px;">
								<input id="t-{task.id}" type="checkbox" checked={task.completed} onchange={(e) => toggleTask(section.id, task.id, e.currentTarget.checked)} />
								<label for="t-{task.id}" class="task-desc" style="text-decoration: {task.completed ? 'line-through' : 'none'}; cursor: pointer;">
									{task.description}
								</label>
								<label style="display: flex; align-items: center; gap: 3px; cursor: pointer; font-size: 0.7rem;" title={tr('Require photo to complete')}>
									<input type="checkbox" checked={task.requiredPhoto} onchange={(e) => toggleRequiredPhoto(section.id, task.id, e.currentTarget.checked)} />
									📷
								</label>
							</div>
							<div style="display: flex; align-items: center; gap: 8px;">
								<label class="btn btn-outline btn-sm" style="cursor: pointer; font-size: 0.75rem; padding: 4px 8px; display: inline-flex; align-items: center; gap: 4px;">
									📎 {uploadingPhotoForTask === task.id ? tr('Uploading...') : tr('Photo')}
									<input type="file" accept="image/*" style="display: none;" onchange={(e) => handlePhotoFile(section.id, task.id, e)} disabled={uploadingPhotoForTask === task.id} />
								</label>
								{#if task.photos && task.photos.length > 0}
									{#each task.photos as photo}
										<button
											class="btn btn-success btn-sm"
											style="padding: 2px 6px; font-size: 0.7rem;"
											onclick={() => viewingPhoto = photo}
										>
											{tr('🖼 View')}
										</button>
									{/each}
								{/if}
							</div>
						</div>
					{/each}

					{#if addingTaskToSection === section.id}
						<div class="row mt-2">
							<div class="col"><input placeholder={tr('Task description...')} bind:value={newTaskDesc} onkeydown={(e) => e.key === 'Enter' && addTask(section.id)} /></div>
							<label style="display: flex; align-items: center; gap: 4px; cursor: pointer; font-size: 0.8rem; white-space: nowrap;">
								<input type="checkbox" bind:checked={newTaskRequiredPhoto} />
								📷 {tr('req')}
							</label>
							<button class="btn btn-primary btn-sm" onclick={() => addTask(section.id)}>{tr('Add')}</button>
							<button class="btn btn-outline btn-sm" onclick={() => { addingTaskToSection = null; newTaskRequiredPhoto = false; }}>{tr('Cancel')}</button>
						</div>
					{:else}
						<button class="btn btn-outline btn-sm mt-2" onclick={() => addingTaskToSection = section.id}>
							{tr('+ Add Task')}
						</button>
					{/if}
				</div>
			</details>
		{/each}

		<!-- Add Section -->
		<div class="row mt-4">
			<div class="col"><input placeholder={tr('New section name (e.g. Break Room)...')} bind:value={newSectionName} onkeydown={(e) => e.key === 'Enter' && addSection()} /></div>
			<button class="btn btn-primary" onclick={addSection}>{tr('+ Add Section')}</button>
		</div>
	{/if}

	<!-- Worker Assignment Modal -->
	<Modal bind:open={showAssignPanel} title={tr('Worker Assignment')} maxWidth="440px">
		<!-- Assigned Workers -->
		{#if assignments.length > 0}
			<div style="margin-bottom: 12px;">
				<span class="text-secondary" style="font-size: 0.8rem;">{tr('Assigned')}</span>
				{#each assignments as a}
					<div style="display: flex; align-items: center; gap: 8px; padding: 6px 0;">
						<span style="font-weight: 500;">{a.worker.firstName} {a.worker.lastName}</span>
						<button class="btn btn-danger btn-sm" style="padding: 2px 8px; font-size: 0.7rem;"
							onclick={() => removeAssignment(a.id)}>{tr('✕ Remove')}</button>
					</div>
				{/each}
			</div>
		{/if}

		<!-- Assign New Worker -->
		{#if unassignedWorkers().length > 0}
			<div class="row" style="gap: 8px;">
				<div class="col">
					<select bind:value={assigningWorkerId}>
						<option value="">{tr('— Select worker —')}</option>
						{#each unassignedWorkers() as w}
							<option value={w.id}>{w.firstName} {w.lastName}</option>
						{/each}
					</select>
				</div>
				<button class="btn btn-primary btn-sm" onclick={assignWorker} disabled={assignSaving || !assigningWorkerId}>
					{assignSaving ? tr('Assigning...') : tr('Assign')}
				</button>
			</div>
		{:else}
			<p class="text-secondary" style="font-size: 0.85rem;">{tr('All active workers are assigned to this job.')}</p>
		{/if}
	</Modal>

	<!-- Edit Job Details Modal -->
	<Modal bind:open={showEditPanel} title={tr('Edit Job Details')} maxWidth="440px">
		<div class="mb-2"><label for="ejDate">{tr('Scheduled')}</label><input id="ejDate" type="datetime-local" bind:value={editScheduled} /></div>
		<div class="mb-2"><label for="ejAddr">{tr('Address')}</label><input id="ejAddr" maxlength="191" bind:value={editAddress} /></div>
		<div class="row mb-2">
			<div class="col"><label for="ejTotal">{tr('Total ($)')}</label><input id="ejTotal" type="number" step="0.01" min="0" bind:value={editTotal} /></div>
			<div class="col" style="display: flex; align-items: flex-end; gap: 8px;">
				<label style="display: flex; align-items: center; gap: 4px; cursor: pointer; font-size: 0.85rem;">
					<input type="checkbox" bind:checked={editIsRecurring} />
					{tr('Recurring')}
				</label>
			</div>
		</div>
		{#if editIsRecurring}
			<div class="row mb-2">
				<div class="col">
					<label for="ejPattern">{tr('Frequency')}</label>
					<select id="ejPattern" bind:value={editRecurrencePattern}>
						<option value="">{tr('— Select —')}</option>
						<option value="weekly">{tr('Weekly')}</option>
						<option value="biweekly">{tr('Biweekly')}</option>
						<option value="fourWeekly">{tr('Every 4 Weeks')}</option>
						<option value="monthly">{tr('Monthly')}</option>
					</select>
				</div>
				<div class="col"><label for="ejEndDate">{tr('End Date')}</label><input id="ejEndDate" type="date" bind:value={editRecurrenceEndDate} /></div>
			</div>
		{/if}
		<div class="mb-4"><label for="ejNotes">{tr('Notes')}</label><textarea id="ejNotes" rows="2" bind:value={editNotes}></textarea></div>
		<div style="display: flex; gap: 8px;">
			<button class="btn btn-primary btn-sm" onclick={saveEdit} disabled={editSaving}>
				{editSaving ? tr('Saving...') : tr('Save')}
			</button>
			<button class="btn btn-outline btn-sm" onclick={() => showEditPanel = false}>{tr('Cancel')}</button>
		</div>
	</Modal>
{/if}
