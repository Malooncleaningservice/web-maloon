import { prisma } from '$lib/prisma';
import { parseDateTime } from '$lib/server/business-time';
import { alertAssigned, alertUnassigned } from '$lib/server/alerts';
import { findAssignmentProblem, lockJobAndWorker } from '$lib/server/assignments';
import { workerName } from '$lib/server/worker-fields';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { apiHandler } from '$lib/api-error';

export const GET: RequestHandler = apiHandler(async ({ params }) => {
	const assignments = await prisma.jobAssignment.findMany({
		where: { jobId: params.id },
		include: { worker: workerName }
	});
	return json(assignments);
});

export const POST: RequestHandler = apiHandler(async ({ params, request }) => {
	const { workerId, scheduledDate } = await request.json();
	const jobId = params.id!;

	const response = await prisma.$transaction(async (tx: any) => {
		await lockJobAndWorker(tx, jobId, workerId);

		const job = await tx.job.findUnique({ where: { id: jobId }, select: { scheduledDate: true } });
		if (!job) return json({ error: 'Job not found' }, { status: 404 });

		if (await tx.jobAssignment.findFirst({ where: { jobId, workerId }, select: { id: true } })) {
			return json({ error: 'Worker is already assigned to this job' }, { status: 409 });
		}

		const when: Date | null = scheduledDate ? parseDateTime(scheduledDate) : job.scheduledDate;
		const problem = when && await findAssignmentProblem(tx, { jobId, workerId, when });
		if (problem) {
			const { message, code: _code, ...details } = problem;
			return json({ error: message, ...details }, { status: 409 });
		}

		const assignment = await tx.jobAssignment.create({
			data: { jobId, workerId, scheduledDate: when ?? undefined },
		});
		return json(assignment, { status: 201 });
	});
	if (response.ok) alertAssigned(jobId, workerId);
	return response;
});

export const DELETE: RequestHandler = apiHandler(async ({ params, request }) => {
	const { assignmentId } = await request.json();

	const assignment = await prisma.jobAssignment.findUnique({
		where: { id: assignmentId },
		select: { jobId: true, workerId: true }
	});
	if (!assignment || assignment.jobId !== params.id) {
		return json({ error: 'Assignment not found' }, { status: 404 });
	}

	await prisma.jobAssignment.delete({ where: { id: assignmentId } });
	alertUnassigned(assignment.jobId, assignment.workerId);
	return json({ success: true });
});
