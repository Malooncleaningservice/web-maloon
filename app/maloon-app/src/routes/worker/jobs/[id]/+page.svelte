<script lang="ts">
	import { tr, locale, statusText } from '$lib/i18n';
	import { page } from '$app/stores';
	import { onMount } from 'svelte';
	import PhotoViewer, { type PhotoView } from '$lib/components/PhotoViewer.svelte';

	let jobId = $state('');
	let job = $state<any>(null);
	let loading = $state(true);
	let uploadingPhotoForTask = $state<string | null>(null);
	let viewingPhoto = $state<PhotoView | null>(null);
	let updatingStatus = $state(false);
	let statusError = $state('');
	let openSections = $state<Record<string, boolean>>({});

	// Photo-upload error state, keyed by taskId. Replaces the generic alert().
	let photoErrorForTask = $state<Record<string, string>>({});

	// Whether we're currently acquiring GPS for a given task's upload.
	let locatingForTask = $state<string | null>(null);

	// Location-permission state, surfaced once per session.
	// 'unknown' | 'granted' | 'denied' | 'unavailable'
	let locationStatus = $state<'unknown' | 'granted' | 'denied' | 'unavailable'>('unknown');

	let user = $state<{ id: string; role?: string; workerId: string | null } | null>(null);

	onMount(async () => {
		jobId = $page.params.id ?? '';
		try {
			const meRes = await fetch('/api/auth/me');
			if (meRes.ok) user = await meRes.json();
		} catch { /* ignore */ }
		probeLocationAvailability();
		await loadJob();
	});

	// Detect whether geolocation is available + whether permission is already granted.
	// We don't actually request permission here — we wait until the worker tries to
	// upload a photo, so we don't surprise them with a prompt on page load.
	function probeLocationAvailability() {
		if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
			locationStatus = 'unavailable';
			return;
		}
		if (navigator.permissions) {
			navigator.permissions
				.query({ name: 'geolocation' as PermissionName })
				.then((p) => {
					if (p.state === 'granted') locationStatus = 'granted';
					else if (p.state === 'denied') locationStatus = 'denied';
					// 'prompt' -> leave as 'unknown'
					p.onchange = () => {
						if (p.state === 'granted') locationStatus = 'granted';
						else if (p.state === 'denied') locationStatus = 'denied';
					};
				})
				.catch(() => { /* ignore — fall back to prompt at upload time */ });
		}
	}

	async function loadJob() {
		try {
			const res = await fetch(`/api/worker/jobs/${jobId}`);
			if (res.ok) job = await res.json();
		} catch { /* ignore */ }
		if (job && Object.keys(openSections).length === 0) {
			let firstIncompleteFound = false;
			for (const s of job.sections || []) {
				const done = sectionDone(s);
				if (!done && !firstIncompleteFound) {
					openSections[s.id] = true;
					firstIncompleteFound = true;
				} else {
					openSections[s.id] = !done;
				}
			}
		}
		loading = false;
	}

	function sectionDone(section: any): boolean {
		return (section.tasks || []).length > 0 && section.tasks.every((t: any) => t.completed);
	}

	function progress(): { total: number; done: number } {
		let total = 0, done = 0;
		for (const s of job?.sections || []) {
			for (const t of s.tasks || []) {
				total++;
				if (t.completed) done++;
			}
		}
		for (const t of job?.startWithTasks || []) {
			total++;
			if (t.completed) done++;
		}
		return { total, done };
	}

	function missingPhotoCount(): number {
		let n = 0;
		for (const s of job?.sections || []) {
			for (const t of s.tasks || []) {
				if (t.requiredPhoto && (!t.photos || t.photos.length === 0)) n++;
			}
		}
		return n;
	}

	function canFinish(): boolean {
		const p = progress();
		return p.total > 0 && p.done === p.total && missingPhotoCount() === 0;
	}

	async function toggleTask(taskId: string, completed: boolean, comment?: string) {
		const section = (job.sections || []).find((s: any) =>
			(s.tasks || []).some((t: any) => t.id === taskId)
		);
		if (!section) return;

		const task = section.tasks.find((t: any) => t.id === taskId);
		const prevCompleted = task.completed;
		const prevComment = task.comment;

		task.completed = completed;
		task.comment = comment || task.comment;

		try {
			const res = await fetch('/api/worker/tasks', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ taskId, completed, comment: comment || undefined })
			});
			if (!res.ok) throw new Error(await res.text());
			if (completed && sectionDone(section)) {
				openSections[section.id] = false;
				const next = (job.sections || []).find((s: any) => !sectionDone(s));
				if (next) openSections[next.id] = true;
			}
		} catch {
			task.completed = prevCompleted;
			task.comment = prevComment;
		}
	}

	async function uploadTaskPhoto(taskId: string, file: File) {
		// Clear any previous error for this task.
		photoErrorForTask = { ...photoErrorForTask, [taskId]: '' };

		// --- 1. Acquire GPS position (required) ---
		let position: { lat: number; lon: number; accuracy: number; takenAt: string } | null = null;
		locatingForTask = taskId;
		try {
			position = await getCurrentPosition();
		} catch (e) {
			const msg = e instanceof Error ? e.message : tr('Could not get your location.');
			photoErrorForTask = { ...photoErrorForTask, [taskId]: msg };
			if (msg === tr('Location permission was denied. Photos can only be taken with location enabled. Please allow location in your browser settings and try again.')) locationStatus = 'denied';
			return;
		} finally {
			locatingForTask = null;
		}

		// --- 2. Upload with location attached ---
		uploadingPhotoForTask = taskId;
		const task = (job.sections || []).flatMap((s: any) => s.tasks || []).find((t: any) => t.id === taskId);
		const shouldAutoComplete = task && task.requiredPhoto && !task.completed;
		try {
			const formData = new FormData();
			formData.append('file', file);
			formData.append('latitude', String(position.lat));
			formData.append('longitude', String(position.lon));
			formData.append('accuracy', String(position.accuracy));
			formData.append('photoTakenAt', position.takenAt);

			const uploadRes = await fetch(`/api/upload?type=task-photo&taskId=${taskId}`, {
				method: 'POST',
				body: formData,
			});
			if (!uploadRes.ok) {
				let serverMsg = await uploadRes.text().catch(() => '');
				try {
					const parsed = JSON.parse(serverMsg);
					serverMsg = parsed.error || serverMsg;
				} catch { /* keep raw text */ }
				photoErrorForTask = { ...photoErrorForTask, [taskId]: serverMsg || tr('Upload failed.') };
				return;
			}
			locationStatus = 'granted';
			const uploadData = await uploadRes.json().catch(() => ({}));
			await loadJob();
			if (shouldAutoComplete) {
				await toggleTask(taskId, true);
			}
			// Open the photo preview so the worker can confirm the recorded
			// location/time and add a comment right away.
			if (uploadData.photo) {
				viewingPhoto = uploadData.photo;
			}
		} catch (e) {
			console.error('Photo upload failed', e);
			photoErrorForTask = {
				...photoErrorForTask,
				[taskId]: tr('Network error — check your connection and try again.'),
			};
		} finally {
			uploadingPhotoForTask = null;
		}
	}

	// Wrap navigator.geolocation.getCurrentPosition in a promise with a timeout.
	// High accuracy is required so the geofence (150 m) is meaningful.
	function getCurrentPosition(): Promise<{ lat: number; lon: number; accuracy: number; takenAt: string }> {
		return new Promise((resolve, reject) => {
			if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
				locationStatus = 'unavailable';
				reject(new Error(tr('Location is unavailable on this device. Photos require location permission.')));
				return;
			}
			const startedAt = new Date().toISOString();
			navigator.geolocation.getCurrentPosition(
				(pos) => {
					if (pos.coords.latitude == null || pos.coords.longitude == null) {
						reject(new Error(tr('Could not get your location. Please try again.')));
						return;
					}
					// Prefer the GPS fix timestamp (more accurate to the photo moment)
					// over startedAt, which is set before the (up to 12s) GPS lock.
					const fixTs = pos.timestamp ? new Date(pos.timestamp).toISOString() : startedAt;
					resolve({
						lat: pos.coords.latitude,
						lon: pos.coords.longitude,
						accuracy: pos.coords.accuracy ?? 0,
						takenAt: fixTs,
					});
				},
				(err) => {
					if (err.code === err.PERMISSION_DENIED) {
						locationStatus = 'denied';
						reject(new Error(tr('Location permission was denied. Photos can only be taken with location enabled. Please allow location in your browser settings and try again.')));
					} else if (err.code === err.POSITION_UNAVAILABLE) {
						reject(new Error(tr('Your location is unavailable right now. Try moving to an open area and retry.')));
					} else if (err.code === err.TIMEOUT) {
						reject(new Error(tr('Took too long to get your location. Try again.')));
					} else {
						reject(new Error(tr('Could not get your location: {reason}', { reason: err.message || tr('unknown error') })));
					}
				},
				{ enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
			);
		});
	}

	function handlePhotoFile(taskId: string, event: Event) {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];
		if (file) uploadTaskPhoto(taskId, file);
		input.value = '';
	}

	function openCamera(taskId: string) {
		const input = document.getElementById(`photo-input-${taskId}`) as HTMLInputElement | null;
		input?.click();
	}

	// Workers can edit comments only on their own photos; admins can edit any.
	function canEditPhoto(photo: any): boolean {
		if (user?.role === 'admin') return true;
		return !!photo?.takenBy && !!user?.workerId && photo.takenBy === user.workerId;
	}

	// Merge an updated photo (e.g. new comment) back into the in-memory job.
	function updatePhotoInJob(updated: PhotoView) {
		if (!job) return;
		job = {
			...job,
			sections: (job.sections || []).map((s: any) => ({
				...s,
				tasks: (s.tasks || []).map((t: any) => ({
					...t,
					photos: (t.photos || []).map((p: any) => (p.id === updated.id ? { ...p, ...updated } : p)),
				})),
			})),
		};
	}

	function handlePhotoSaved(updated: PhotoView) {
		updatePhotoInJob(updated);
		viewingPhoto = { ...viewingPhoto, ...updated };
	}

	function handleTaskTap(task: any) {
		if (uploadingPhotoForTask || locatingForTask) return;
		if (!task.completed && task.requiredPhoto && (!task.photos || task.photos.length === 0)) {
			if (locationStatus === 'denied') {
				photoErrorForTask = {
					...photoErrorForTask,
					[task.id]: tr('Location permission was denied. Photos require location access — enable it in your browser settings and retry.')
				};
				return;
			}
			if (locationStatus === 'unavailable') {
				photoErrorForTask = {
					...photoErrorForTask,
					[task.id]: tr('This device does not support location. Photos can only be taken on a location-enabled device.')
				};
				return;
			}
			openCamera(task.id);
			return;
		}
		toggleTask(task.id, !task.completed);
	}

	async function toggleStartWith(taskId: string, completed: boolean) {
		const task = job.startWithTasks?.find((t: any) => t.id === taskId);
		const prevCompleted = task?.completed;

		if (task) task.completed = completed;

		try {
			const res = await fetch('/api/worker/start-with', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ taskId, completed })
			});
			if (!res.ok) throw new Error(await res.text());
		} catch {
			if (task) task.completed = prevCompleted;
		}
	}

	async function updateStatus(status: 'in_progress' | 'completed') {
		updatingStatus = true;
		statusError = '';
		try {
			const res = await fetch(`/api/worker/jobs/${jobId}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ status })
			});
			if (res.ok) {
				job = { ...job, status };
			} else {
				const data = await res.json().catch(() => ({}));
				statusError = data.error || tr('Failed to update job status.');
			}
		} catch {
			statusError = tr('Network error.');
		} finally {
			updatingStatus = false;
		}
	}

	function mapsUrl(address: string): string {
		return `https://maps.google.com/?q=${encodeURIComponent(address)}`;
	}

	function jobHasPhotoTasks(j: any): boolean {
		return (j?.sections || []).some((s: any) =>
			(s.tasks || []).some((t: any) => t.requiredPhoto)
		);
	}

	function blockingSummary(): string {
		const p = progress();
		const remaining = p.total - p.done;
		const photos = missingPhotoCount();
		const parts: string[] = [];
		if (remaining > 0) parts.push(remaining === 1 ? tr('1 task left') : tr('{n} tasks left', { n: remaining }));
		if (photos > 0) parts.push(photos === 1 ? tr('1 required photo missing') : tr('{n} required photos missing', { n: photos }));
		return parts.join(' · ');
	}
</script>

<PhotoViewer
	photo={viewingPhoto}
	canEditComment={viewingPhoto ? canEditPhoto(viewingPhoto) : false}
	onClose={() => viewingPhoto = null}
	onSaved={handlePhotoSaved}
/>

{#if loading}
	<div class="card" style="text-align: center; padding: 40px;">
		<p class="text-secondary">{tr('Loading job...')}</p>
	</div>
{:else if job}
	{@const p = progress()}
	<div class="job-sticky-header">
		<div style="display: flex; align-items: center; gap: 10px;">
			<a href="/worker/jobs" aria-label={tr('Back to jobs')} style="color: var(--primary); text-decoration: none; font-size: 1.3rem; line-height: 1; padding: 4px 8px 4px 0;">←</a>
			<div style="flex: 1; min-width: 0;">
				<h2 style="font-size: 1.05rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">{job.clientName}</h2>
			</div>
			<span class="badge badge-status-{job.status}">
				{statusText(job.status).toUpperCase()}
			</span>
		</div>
		{#if p.total > 0}
			<div style="display: flex; align-items: center; gap: 10px; margin-top: 8px;">
				<div class="progress-track" style="flex: 1;">
					<div class="progress-fill" style="width: {p.done / p.total * 100}%"></div>
				</div>
				<span style="font-size: 0.75rem; font-weight: 600; white-space: nowrap;">{p.done}/{p.total}</span>
			</div>
		{/if}
	</div>

	<div style="margin-bottom: 16px;">
		<a href={mapsUrl(job.address)} target="_blank" rel="noopener" class="address-link">📍 {job.address}</a>
		{#if job.scheduledDate}
			<p class="text-secondary" style="margin-top: 2px;">📅 {new Date(job.scheduledDate).toLocaleDateString(locale(), { weekday: 'long', month: 'short', day: 'numeric' })}</p>
		{/if}
	</div>

	{#if locationStatus === 'denied' || locationStatus === 'unavailable'}
		<div class="loc-banner warn">
			{#if locationStatus === 'denied'}
				<strong>{tr('📍 Location permission needed.')}</strong>
				{tr("Photos can only be taken with location enabled. Tap your browser's address bar → Site settings → Location → Allow, then reload this page.")}
			{:else}
				<strong>{tr('📍 Location unavailable.')}</strong>
				{tr("This device doesn't support location. Photos must be taken from a location-enabled phone or tablet.")}
			{/if}
		</div>
	{:else if locationStatus === 'unknown' && jobHasPhotoTasks(job)}
		<div class="loc-banner info">
			<strong>{tr('📍 Location required for photos.')}</strong>
			{tr("When you take a photo, we'll ask for your location to verify you're at the job site.")}
		</div>
	{/if}

	{#if job.notes}
		<div class="card card-tint-warn">
			<strong>{tr('📝 Notes:')}</strong> {job.notes}
		</div>
	{/if}

	{#if statusError}
		<div class="msg-error">
			{statusError}
		</div>
	{/if}

	{#if job.status === 'pending'}
		<button class="btn btn-primary btn-block" style="margin-bottom: 16px;" onclick={() => updateStatus('in_progress')} disabled={updatingStatus}>
			{updatingStatus ? tr('Starting...') : tr('▶ Start Job')}
		</button>
	{/if}

	<!-- Start-With Tasks (prep) -->
	{#if job.startWithTasks?.length}
		<div class="card card-tint-info">
			<h3 style="font-size: 1rem; margin-bottom: 4px;">{tr('🔑 Before You Start')}</h3>
			{#each job.startWithTasks as swt}
				<button class="wtask-row" onclick={() => toggleStartWith(swt.id, !swt.completed)}>
					<span class="wcheck" class:done={swt.completed}>{swt.completed ? '✓' : ''}</span>
					<span class="wtask-desc" class:done={swt.completed}>{swt.description}</span>
				</button>
			{/each}
		</div>
	{/if}

	<!-- Sections & Tasks -->
	{#if job.sections?.length}
		{#each job.sections as section}
			<details class="section-card" open={openSections[section.id]} ontoggle={(e) => openSections[section.id] = (e.target as HTMLDetailsElement).open}>
				<summary>
					<span>
						{#if sectionDone(section)}<span class="section-check">✓ </span>{/if}
						{section.name}
					</span>
					<span class="text-secondary">
						{section.tasks?.filter((t: any) => t.completed).length || 0}/{section.tasks?.length || 0}
					</span>
				</summary>
				<div class="section-body">
				{#each section.tasks as task}
					{@const needsPhoto = task.requiredPhoto && (!task.photos || task.photos.length === 0)}
					{@const isBusy = uploadingPhotoForTask === task.id || locatingForTask === task.id}
					<button class="wtask-row" onclick={() => handleTaskTap(task)} disabled={isBusy}>
						<span class="wcheck" class:done={task.completed} class:camera={!task.completed && needsPhoto}>
							{task.completed ? '✓' : !task.completed && needsPhoto ? '📸' : ''}
						</span>
						<span style="flex: 1;">
							<span class="wtask-desc" class:done={task.completed} style="display: block;">{task.description}</span>
							{#if locatingForTask === task.id}
								<span class="wtask-meta">{tr('📡 Getting your location…')}</span>
							{:else if uploadingPhotoForTask === task.id}
								<span class="wtask-meta">{tr('Uploading photo…')}</span>
							{:else if needsPhoto}
								<span class="wtask-meta required">{tr('📸 Photo required — tap to take one')}</span>
							{:else if task.requiredPhoto}
								<span class="wtask-meta">{tr('📸 Photo added')}</span>
							{/if}
							{#if task.comment}
								<span class="wtask-meta" style="display: block;">💬 {task.comment}</span>
							{/if}
						</span>
					</button>
					{#if photoErrorForTask[task.id]}
						<div class="photo-error">
							<span>⚠ {photoErrorForTask[task.id]}</span>
							<button class="photo-error-retry" onclick={() => openCamera(task.id)} disabled={isBusy}>{tr('Retry')}</button>
						</div>
					{/if}
					<input id="photo-input-{task.id}" type="file" accept="image/*" capture="environment" style="display: none;" onchange={(e) => handlePhotoFile(task.id, e)} disabled={isBusy} />
					<div class="photo-thumbs">
						{#each task.photos || [] as photo}
							<div class="photo-thumb-wrap">
								<button style="padding: 0; border: none; background: none; cursor: pointer;" onclick={() => viewingPhoto = photo} aria-label={tr('View task photo')}>
									<!-- svelte-ignore a11y_img_redundant_alt -->
									<img src={photo.url} alt={tr('Task photo')} />
								</button>
								{#if photo.photoTakenAt || photo.takenAt}
									<span class="photo-time-chip">
										🕒 {new Date(photo.photoTakenAt || photo.takenAt).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })}
									</span>
								{/if}
							</div>
						{/each}
						<button class="add-photo-btn" onclick={() => openCamera(task.id)} disabled={uploadingPhotoForTask === task.id}>
							<span class="icon">📸</span>
							<span>{uploadingPhotoForTask === task.id ? '...' : (task.photos?.length ? tr('Add') : tr('Photo'))}</span>
						</button>
					</div>
					{/each}
				</div>
			</details>
		{/each}
	{:else}
		<div class="card" style="text-align: center; padding: 40px;">
			<p class="text-secondary">{tr('No tasks defined for this job yet.')}</p>
		</div>
	{/if}

	{#if job.status === 'in_progress'}
		<div style="margin-top: 20px;">
			{#if !canFinish()}
				<p class="text-secondary" style="text-align: center; margin-bottom: 8px;">{blockingSummary()}</p>
			{/if}
			<button class="btn btn-success btn-block" onclick={() => updateStatus('completed')} disabled={updatingStatus || !canFinish()}>
				{updatingStatus ? tr('Finishing...') : tr('✓ Finish Job')}
			</button>
		</div>
	{:else if job.status === 'completed'}
		<div class="card card-tint-success" style="text-align: center; margin-top: 20px;">
			<strong style="color: var(--success);">{tr('✓ Job completed — nice work!')}</strong>
		</div>
	{/if}
{:else}
	<div class="card" style="text-align: center; padding: 40px;">
		<p class="text-secondary">{tr('Job not found.')}</p>
	</div>
{/if}
