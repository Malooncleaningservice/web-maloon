<script lang="ts">
	import { tr, locale, statusText } from '$lib/i18n';
 	import { page } from '$app/stores';
 	import { goto } from '$app/navigation';
 	import { onMount } from 'svelte';
 	import { toast } from '$lib/stores/toast.svelte';
 	import { confirmAction } from '$lib/stores/confirm.svelte';
 	import Modal from '$lib/components/Modal.svelte';

	let workerId = $state('');
	let worker = $state<{
		id: string; firstName: string; lastName: string; role: string; status: string;
		email: string; phone: string; notes?: string;
		w9Uploaded: boolean; w9Reviewed: boolean;
		w9FileName?: string; w9FileUrl?: string; w9ParsedName?: string; w9ParsedTin?: string; w9ParsedAddress?: string;
		user?: { id: string; email: string | null; identifierToken: string | null } | null;
		assignments?: Array<{job: {id: string; name: string; scheduledDate?: string; status: string}}>;
	}>({
		id: '', firstName: '', lastName: '', role: 'worker', status: 'active',
		email: '', phone: '', notes: '',
		w9Uploaded: false, w9Reviewed: false,
	});
	let loading = $state(true);
	let editMode = $state(false);
	let editDraft = $state({} as any);
	let saving = $state(false);

	let w9File = $state<File | null>(null);
	let uploadingW9 = $state(false);
	let showingPdfViewer = $state(false);

	// Password reset
	let resettingPassword = $state(false);
	let resetMessage = $state('');
	let resetError = $state('');

	// Pending profile changes
	let profileChanges = $state<Array<{id: string; field: string; oldValue: string | null; newValue: string; status: string; requestedAt: string}>>([]);
	let approvingId = $state('');

	onMount(async () => {
		workerId = $page.params.id;
		await loadWorker();
		await loadProfileChanges();
	});

	async function loadWorker() {
		loading = true;
		try {
			const res = await fetch(`/api/workers/${workerId}`);
			const data = await res.json();
			worker = data;
			editDraft = { ...data };
		} catch (e) {
			console.error('Failed to load worker', e);
		} finally {
			loading = false;
		}
	}

	async function loadProfileChanges() {
		try {
			const res = await fetch(`/api/profile-changes?workerId=${workerId}`);
			if (res.ok) profileChanges = await res.json();
		} catch { /* ignore */ }
	}

	function startEdit() {
		editDraft = { ...worker };
		editMode = true;
	}

	async function saveWorker() {
		saving = true;
		try {
			const res = await fetch(`/api/workers/${workerId}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(editDraft),
			});
			if (!res.ok) throw new Error(await res.text());
			const data = await res.json();
			worker = data;
			editMode = false;
			toast.success(tr('Profile saved.'));
		} catch (e) {
			console.error(e);
			toast.error(tr('Failed to save profile.'));
		} finally {
			saving = false;
		}
	}

	async function markW9Reviewed() {
		try {
			const res = await fetch(`/api/workers/${workerId}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ w9Reviewed: true }),
			});
			if (!res.ok) throw new Error(await res.text());
			worker = { ...worker, w9Reviewed: true };
			toast.success(tr('W-9 marked as reviewed.'));
		} catch (e) {
			console.error(e);
			toast.error(tr('Failed to update W-9 review status.'));
		}
	}

	function handleW9FileSelect(event: Event) {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];
		if (file) {
			w9File = file;
		}
	}

	async function uploadW9() {
		if (!w9File) return;
		uploadingW9 = true;
		try {
			const formData = new FormData();
			formData.append('file', w9File);
			const uploadRes = await fetch(`/api/upload?type=w9&workerId=${workerId}`, {
				method: 'POST',
				body: formData,
			});
			if (!uploadRes.ok) throw new Error(await uploadRes.text());
			const result = await uploadRes.json();
			worker = {
				...worker,
				w9Uploaded: true,
				w9FileName: result.fileName,
				w9FileUrl: result.url,
			};
			w9File = null;
			toast.success(tr('W-9 uploaded.'));
		} catch (e) {
			console.error('W-9 upload failed', e);
			toast.error(tr('Failed to upload W-9.'));
		} finally {
			uploadingW9 = false;
		}
	}

	// --- Password reset ---
	async function resetPassword() {
		const ok = await confirmAction({
			title: tr('Reset this worker\u2019s access?'),
			description: tr('Their current password or access code will stop working immediately, and a new one will be generated.'),
			confirmText: tr('Reset Access'),
			danger: true
		});
		if (!ok) return;

		resettingPassword = true;
		resetMessage = '';
		resetError = '';
		try {
			const res = await fetch(`/api/workers/${workerId}/reset-password`, { method: 'POST' });
			const data = await res.json();
			if (res.ok) {
				worker = { ...worker, user: { ...worker.user, identifierToken: data.identifierToken, id: worker.user?.id ?? '', email: worker.user?.email ?? null } };
				resetMessage = data.message || tr('A new access code has been generated.');
			} else {
				resetError = data.error || tr('Failed to reset password');
			}
		} catch {
			resetError = tr('Network error');
		} finally {
			resettingPassword = false;
		}
	}

	function fieldName(field: string | undefined): string {
		const names: Record<string, string> = {
			firstName: tr('First Name'), lastName: tr('Last Name'),
			w9ParsedName: 'W-9 Name', w9ParsedTin: 'TIN / SSN', w9ParsedAddress: 'W-9 Address',
		};
		return tr(names[field ?? ''] ?? field ?? 'this field');
	}

	// --- Approve / reject profile change ---
	async function handleChangeReview(changeId: string, status: 'approved' | 'rejected') {
		const change = profileChanges.find(c => c.id === changeId);
		if (status === 'approved') {
			const ok = await confirmAction({
				title: tr('Approve change to {field}?', { field: fieldName(change?.field) }),
				description: tr('This will overwrite the worker\'s current {field} with "{value}".', { field: fieldName(change?.field), value: change?.newValue }),
				confirmText: tr('Approve')
			});
			if (!ok) return;
		}
		approvingId = changeId;
		try {
			const res = await fetch(`/api/profile-changes/${changeId}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ status })
			});
			if (!res.ok) throw new Error(await res.text());
			profileChanges = profileChanges.map(c => c.id === changeId ? { ...c, status } : c);
			if (status === 'approved') await loadWorker();
			toast.success(status === 'approved' ? tr('Change approved.') : tr('Change rejected.'));
		} catch (e) {
			console.error(e);
			toast.error(tr('Failed to update the change request.'));
		} finally {
			approvingId = '';
		}
	}

	function isPdf(url: string): boolean {
		return url.startsWith('data:application/pdf') || url.toLowerCase().endsWith('.pdf');
	}

	function isImage(url: string): boolean {
		return url.startsWith('data:image/') || /\.(jpg|jpeg|png|gif|webp)$/i.test(url);
	}

	// --- Delete worker (irreversible) ---
	let deleting = $state(false);
	async function deleteWorker() {
		const ok = await confirmAction({
			title: tr('Delete {name}?', { name: `${worker.firstName} ${worker.lastName}` }),
			description: tr('This permanently removes the worker, their login account, and all job assignments. Their task photos remain on the jobs. This cannot be undone.'),
			confirmText: tr('Delete Worker'),
			danger: true,
		});
		if (!ok) return;
		deleting = true;
		try {
			const res = await fetch(`/api/workers/${workerId}`, { method: 'DELETE' });
			if (!res.ok) {
				const data = await res.json().catch(() => ({}));
				throw new Error(data.error || tr('Delete failed'));
			}
			toast.success(tr('Worker deleted.'));
			goto('/personnel');
		} catch (e) {
			console.error('Delete worker failed', e);
			toast.error(e instanceof Error ? e.message : tr('Failed to delete worker.'));
		} finally {
			deleting = false;
		}
	}
</script>

<a href="/personnel" style="color: var(--primary); text-decoration: none; font-size: 0.9rem; margin-bottom: 12px; display: inline-block;">
	{tr('← Back to Personnel')}
</a>

<Modal
	open={showingPdfViewer && !!worker.w9FileUrl}
	title={tr('W-9 Document')}
	maxWidth="900px"
	onClose={() => (showingPdfViewer = false)}
>
	{#if worker.w9FileUrl}
		{#if isPdf(worker.w9FileUrl)}
			<iframe src={worker.w9FileUrl} style="width: 100%; height: 75vh; border: none;" title="W-9 PDF"></iframe>
		{:else if isImage(worker.w9FileUrl)}
			<img src={worker.w9FileUrl} alt="W-9" style="max-width: 100%; max-height: 75vh; object-fit: contain; display: block; margin: 0 auto;" />
		{/if}
	{/if}
</Modal>

{#if loading}
	<div class="card" style="text-align: center; padding: 40px;">
		<p class="text-secondary">{tr('Loading worker...')}</p>
	</div>
{:else}
	<h2 style="margin-bottom: 16px;">{worker.firstName} {worker.lastName}</h2>

	<!-- Profile -->
	<div class="card">
		<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
			<h3 style="font-size: 1rem;">{tr('Profile')}</h3>
			<button class="btn btn-outline btn-sm" onclick={editMode ? saveWorker : startEdit} disabled={saving}>
				{editMode ? (saving ? tr('Saving...') : tr('Save')) : tr('Edit')}
			</button>
		</div>

		{#if editMode}
			<div class="row mb-2">
				<div class="col"><label for="efn">{tr('First Name')}</label><input id="efn" bind:value={editDraft.firstName} /></div>
				<div class="col"><label for="eln">{tr('Last Name')}</label><input id="eln" bind:value={editDraft.lastName} /></div>
			</div>
			<div class="row mb-2">
				<div class="col"><label for="eem">{tr('Email')}</label><input id="eem" type="email" bind:value={editDraft.email} /></div>
				<div class="col"><label for="eph">{tr('Phone')}</label><input id="eph" bind:value={editDraft.phone} /></div>
			</div>
			<div class="row mb-2">
				<div class="col">
					<label for="ero">{tr('Role')}</label>
					<select id="ero" bind:value={editDraft.role}>
						<option value="worker">{tr('Worker')}</option>
						<option value="supervisor">{tr('Supervisor')}</option>
						<option value="admin">{tr('Admin')}</option>
					</select>
				</div>
				<div class="col">
					<label for="est">{tr('Status')}</label>
					<select id="est" bind:value={editDraft.status}>
						<option value="active">{tr('Active')}</option>
						<option value="inactive">{tr('Inactive')}</option>
					</select>
				</div>
			</div>
			<div class="mb-2"><label for="eno">{tr('Notes')}</label><textarea id="eno" bind:value={editDraft.notes} rows="2"></textarea></div>
		{:else}
			<div class="row mb-2">
				<div class="col"><span class="text-secondary">{tr('Email')}</span><br>{worker.email || '—'}</div>
				<div class="col"><span class="text-secondary">{tr('Phone')}</span><br>{worker.phone || '—'}</div>
			</div>
			<div class="row mb-2">
				<div class="col"><span class="text-secondary">{tr('Role')}</span><br><span class="badge badge-active">{tr(worker.role)}</span></div>
				<div class="col"><span class="text-secondary">{tr('Status')}</span><br><span class="badge badge-active">{tr(worker.status)}</span></div>
			</div>
			<p class="text-secondary">{worker.notes || tr('No notes.')}</p>
		{/if}
	</div>

	<!-- Account / Login Section -->
	<div class="card">
		<h3 style="font-size: 1rem; margin-bottom: 12px;">{tr('🔑 Account & Login')}</h3>
		{#if worker.user}
			<div class="row mb-2">
				<div class="col">
					<span class="text-secondary">{tr('Login Email')}</span><br>
					{#if worker.user?.email}
					{worker.user.email}
				{:else}
					<em>{tr('Not set yet — uses access code')}</em>
				{/if}
				</div>
				<div class="col">
					<span class="text-secondary">{tr('Access Code')}</span><br>
					{#if worker.user.identifierToken}
						<span style="font-family: monospace; font-weight: 600;">{worker.user.identifierToken}</span>
					{:else}
						<span class="text-secondary">—</span>
					{/if}
				</div>
			</div>
			{#if resetMessage}
				<div class="msg-success">{resetMessage}</div>
			{/if}
			{#if resetError}
				<div class="msg-error">{resetError}</div>
			{/if}
			<button class="btn btn-outline btn-sm" onclick={resetPassword} disabled={resettingPassword}>
				{resettingPassword ? tr('Generating...') : tr('🔄 Reset Password / Generate New Code')}
			</button>
		{:else}
			<p class="text-secondary">{tr('No login account linked to this worker.')}</p>
		{/if}
	</div>

	<!-- Pending Profile Changes -->
	{#if profileChanges.length > 0}
		<div class="card">
			<h3 style="font-size: 1rem; margin-bottom: 12px;">{tr('⏳ Pending Changes')}</h3>
			{#each profileChanges.filter(c => c.status === 'pending') as change, i}
				<div style="padding: 10px; border: 1px solid var(--border); border-radius: var(--radius); margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
					<div>
						<strong>{fieldName(change.field)}</strong>
						<span class="text-secondary"> → {change.newValue}</span>
						{#if change.oldValue}<br /><span class="text-secondary">{tr('was:')} {change.oldValue}</span>{/if}
					</div>
					<div style="display: flex; gap: 6px;">
						<button
							class="btn btn-success btn-sm"
							disabled={approvingId === change.id}
							onclick={() => handleChangeReview(change.id, 'approved')}
						>
							{approvingId === change.id ? '...' : tr('✓ Approve')}
						</button>
						<button
							class="btn btn-danger btn-sm"
							disabled={approvingId === change.id}
							onclick={() => handleChangeReview(change.id, 'rejected')}
						>
							{tr('✕ Reject')}
						</button>
					</div>
				</div>
			{/each}
			<!-- Show recent resolved changes -->
			{#each profileChanges.filter(c => c.status !== 'pending').slice(0, 5) as change}
				<div style="padding: 6px 10px; font-size: 0.8rem; color: var(--text-secondary);">
					{fieldName(change.field)} → {change.newValue}
					<span class="badge {change.status === 'approved' ? 'badge-complete' : ''}">{tr(change.status)}</span>
				</div>
			{/each}
		</div>
	{/if}

	<!-- W-9 Section -->
	<div class="card">
		<h3 style="font-size: 1rem; margin-bottom: 12px;">{tr('📄 W-9 Tax Information')}</h3>
		{#if worker.w9Uploaded}
			<div class="row mb-2">
				<div class="col"><span class="text-secondary">{tr('Name on Form')}</span><br>{worker.w9ParsedName || '—'}</div>
				<div class="col"><span class="text-secondary">{tr('TIN')}</span><br>{worker.w9ParsedTin || '—'}</div>
			</div>
			<div class="mb-2"><span class="text-secondary">{tr('Address')}</span><br>{worker.w9ParsedAddress || '—'}</div>
			<div class="mb-2" style="display: flex; align-items: center; gap: 12px;">
				<span class="text-secondary">{tr('File:')}</span>
				<span style="font-size: 0.85rem;">{worker.w9FileName || tr('W-9 Document')}</span>
				<button class="btn btn-outline btn-sm" onclick={() => showingPdfViewer = true}>
					{tr('🔍 View W-9')}
				</button>
			</div>
			<div class="row mt-2" style="gap: 6px;">
				<span class="badge {worker.w9Reviewed ? 'badge-complete' : 'badge-pending'}">
					{worker.w9Reviewed ? tr('✓ Reviewed') : tr('⏳ Pending Review')}
				</span>
				{#if !worker.w9Reviewed}
					<button class="btn btn-success btn-sm" onclick={markW9Reviewed}>{tr('Mark as Reviewed')}</button>
				{/if}
			</div>
		{:else}
			<div style="text-align: center; padding: 24px;">
				<p class="text-secondary mb-4">{tr('No W-9 on file.')}</p>
				<div style="display: flex; flex-direction: column; align-items: center; gap: 12px;">
					<input
						type="file"
						accept=".pdf,.jpg,.jpeg,.png"
						style="max-width: 300px;"
						onchange={handleW9FileSelect}
					/>
					{#if w9File}
						<span style="font-size: 0.85rem; color: var(--primary);">{tr('Selected:')} {w9File.name}</span>
						<button class="btn btn-primary" onclick={uploadW9} disabled={uploadingW9}>
							{uploadingW9 ? tr('Uploading...') : tr('📤 Upload W-9')}
						</button>
					{/if}
				</div>
			</div>
		{/if}
	</div>

	<!-- Assigned Jobs -->
	<div class="card">
		<h3 style="font-size: 1rem; margin-bottom: 8px;">{tr('Assigned Jobs')}</h3>
		{#if worker.assignments?.length}
			{#each worker.assignments as a}
				<a href="/jobs/{a.job.id}" style="text-decoration: none; color: inherit;">
					<div class="task-row" style="cursor: pointer;">
						<span class="task-desc">{a.job.clientName || tr('Unnamed Job')}</span>
						{#if a.job.scheduledDate}<span class="text-secondary">📅 {new Date(a.job.scheduledDate).toLocaleDateString(locale())}</span>{/if}
						<span class="badge badge-pending">{statusText(a.job.status)}</span>
					</div>
				</a>
			{/each}
		{:else}
			<p class="text-secondary">{tr('No jobs assigned.')}</p>
		{/if}
	</div>

	<!-- Danger zone -->
	<div class="card" style="border: 1px solid var(--danger);">
		<h3 style="font-size: 1rem; margin-bottom: 8px; color: var(--danger);">{tr('⚠️ Danger Zone')}</h3>
		<p class="text-secondary" style="font-size: 0.85rem; margin-bottom: 12px;">
			{tr('Deleting a worker is permanent and removes their login and job assignments.')}
		</p>
		<button class="btn btn-danger" onclick={deleteWorker} disabled={deleting}>
			{deleting ? tr('Deleting...') : tr('🗑 Delete Worker')}
		</button>
	</div>
{/if}