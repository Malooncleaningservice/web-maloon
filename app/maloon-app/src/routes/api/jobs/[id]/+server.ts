import { prisma } from '$lib/prisma';
import { parseDateTime } from '$lib/server/business-time';
import { workerName } from '$lib/server/worker-fields';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { apiHandler } from '$lib/api-error';
import { geocodeAddress } from '$lib/geo';
import { alertJobChange, alertJobDeleted, alertJobFinished } from '$lib/server/alerts';
import { lockJobAndWorker, moveAssignments } from '$lib/server/assignments';
import { VALID_STATUS_TRANSITIONS } from '$lib/server/job-status';

export const GET: RequestHandler = apiHandler(async ({ params }) => {
	const job = await prisma.job.findUnique({
		where: { id: params.id },
		include: {
			client: true,
			quote: true,
			sections: {
				orderBy: { sortOrder: 'asc' },
				include: {
					tasks: {
						orderBy: { sortOrder: 'asc' },
						include: { photos: true }
					}
				}
			},
			startWithTasks: { orderBy: { sortOrder: 'asc' } },
			assignments: { include: { worker: workerName } }
		}
	});
	if (!job) return json({ error: 'Not found' }, { status: 404 });
	return json(job);
});

export const PATCH: RequestHandler = apiHandler(async ({ params, request, locals }) => {
	const data = await request.json();

	const updateData: any = {};

	if (data.clientName !== undefined) updateData.clientName = data.clientName;
	if (data.clientPhone !== undefined) updateData.clientPhone = data.clientPhone;
	if (data.clientEmail !== undefined) updateData.clientEmail = data.clientEmail;
	if (data.clientId !== undefined) updateData.clientId = data.clientId;
	if (data.address !== undefined) {
		updateData.address = data.address;
		// Re-geocode when the address changes so the geofence stays accurate.
		// Soft-fail: leaves lat/long as-is if geocoding returns nothing, but we
		// null them so we don't geofence against the wrong spot.
		const coords = await geocodeAddress(data.address || '');
		updateData.latitude = coords ? coords.lat : null;
		updateData.longitude = coords ? coords.lon : null;
	}
	if (data.notes !== undefined) updateData.notes = data.notes;
	if (data.total !== undefined) updateData.total = data.total;
	if (data.isRecurring !== undefined) updateData.isRecurring = data.isRecurring;
	if (data.recurrencePattern !== undefined) updateData.recurrencePattern = data.recurrencePattern;
	if (data.recurrenceEndDate !== undefined) {
		updateData.recurrenceEndDate = data.recurrenceEndDate ? new Date(data.recurrenceEndDate) : null;
	}
	if (data.scheduledDate !== undefined) {
		updateData.scheduledDate = data.scheduledDate ? parseDateTime(data.scheduledDate) : null;
	}

	if (data.status !== undefined) {
		const current = await prisma.job.findUnique({
			where: { id: params.id },
			select: { status: true }
		});
		if (!current) return json({ error: 'Job not found' }, { status: 404 });

		const allowed = VALID_STATUS_TRANSITIONS[current.status] ?? [];
		if (!allowed.includes(data.status)) {
			return json({
				error: `Cannot transition from "${current.status}" to "${data.status}"`,
				allowed
			}, { status: 400 });
		}

		if (data.status === 'completed') {
			const sections = await prisma.jobSection.findMany({
				where: { jobId: params.id },
				select: {
					tasks: { select: { completed: true } }
				}
			});
			const allDone = sections.every(s => s.tasks.every(t => t.completed));
			if (!allDone) {
				return json({ error: 'All tasks must be completed before marking the job as complete' }, { status: 400 });
			}
		}

		updateData.status = data.status;
		// Track when the job was completed (and clear it if reopened).
		updateData.completedAt = data.status === 'completed' ? new Date() : null;
	}

	const saved = await prisma.$transaction(async (tx: any) => {
		const jobId = params.id!;
		await lockJobAndWorker(tx, jobId);
		const before = await tx.job.findUnique({ where: { id: jobId }, select: { scheduledDate: true, status: true } });
		if (!before) return null;

		const job = await tx.job.update({ where: { id: jobId }, data: updateData });
		const moved = (job.scheduledDate?.getTime() ?? null) !== (before.scheduledDate?.getTime() ?? null);
		const warnings = moved ? await moveAssignments(tx, jobId, before.scheduledDate, job.scheduledDate) : [];
		return { before, job, warnings };
	});
	if (!saved) return json({ error: 'Job not found' }, { status: 404 });

	const { before, job, warnings } = saved;
	alertJobChange(job.id, before, job);
	if (before.status !== 'completed' && job.status === 'completed') alertJobFinished(job.id, locals.user);
	return json({ ...job, warnings });
});

export const DELETE: RequestHandler = apiHandler(async ({ params }) => {
	// Read first: afterwards nothing says who was on the job.
	const gone = await prisma.job.findUnique({
		where: { id: params.id },
		select: { clientName: true, status: true, scheduledDate: true, assignments: { select: { workerId: true } } }
	});
	await prisma.$transaction(async (tx: typeof prisma) => {
		await tx.jobAssignment.deleteMany({ where: { jobId: params.id } });
		await tx.startWithTask.deleteMany({ where: { jobId: params.id } });
		const sections = await tx.jobSection.findMany({ where: { jobId: params.id }, select: { id: true } });
		for (const s of sections) {
			await tx.taskPhoto.deleteMany({ where: { task: { sectionId: s.id } } });
			await tx.jobTask.deleteMany({ where: { sectionId: s.id } });
		}
		await tx.jobSection.deleteMany({ where: { jobId: params.id } });
		// Detach child recurring jobs so the FK constraint isn't violated.
		await tx.job.updateMany({
			where: { recurringTemplateId: params.id },
			data: { recurringTemplateId: null }
		});
		await tx.job.delete({ where: { id: params.id } });
	});
	if (gone) alertJobDeleted(gone);
	return json({ success: true });
});
