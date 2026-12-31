import { WriteError, agentWrite, checkNotStale, dateTime, text } from '$lib/server/agent-writes';
import { alertAssigned } from '$lib/server/alerts';
import { findAssignmentProblem, lockJobAndWorker } from '$lib/server/assignments';
import { toLocalIso } from '$lib/server/business-time';

export const POST = agentWrite({
	action: 'job.assign',
	entityType: 'assignment',
	fields: { jobId: text(191), workerId: text(191), scheduledDate: dateTime },
	required: ['jobId', 'workerId'],
	staleCheck: true,
	async apply(tx, { jobId, workerId, ...input }) {
		await lockJobAndWorker(tx, jobId, workerId);
		const job = await tx.job.findUnique({
			where: { id: jobId },
			select: { scheduledDate: true, status: true, updatedAt: true },
		});
		if (!job) throw new WriteError(404, 'not_found', 'Job not found', 'jobId');
		const worker = await tx.worker.findUnique({ where: { id: workerId }, select: { status: true } });
		if (!worker) throw new WriteError(404, 'not_found', 'Worker not found', 'workerId');
		checkNotStale(job.updatedAt, input);

		if (job.status === 'completed' || job.status === 'cancelled') {
			throw new WriteError(409, 'invalid_transition', `This job is ${job.status}`, 'jobId');
		}
		if (worker.status !== 'active') {
			throw new WriteError(409, 'not_available', 'Worker is not active', 'workerId');
		}
		if (await tx.jobAssignment.findFirst({ where: { jobId, workerId }, select: { id: true } })) {
			throw new WriteError(409, 'already_assigned', 'Worker is already assigned to this job', 'workerId');
		}

		const when: Date | null = input.scheduledDate ?? job.scheduledDate;
		const problem = when && await findAssignmentProblem(tx, { jobId, workerId, when });
		if (problem) {
			// The other job is given by id only, not by its client's name.
			throw new WriteError(409, problem.code, problem.message, 'workerId', problem.code === 'schedule_conflict'
				? { conflict: { jobId: problem.conflict.jobId, scheduledDate: toLocalIso(problem.conflict.scheduledDate) } }
				: { availability: problem.availability });
		}

		const assignment = await tx.jobAssignment.create({
			data: { jobId, workerId, scheduledDate: when },
			select: { id: true },
		});
		return {
			entityId: assignment.id,
			before: null,
			after: { jobId, workerId, scheduledDate: when && toLocalIso(when) },
			warnings: when ? [] : ['Job has no date, so clashes and availability were not checked'],
			updatedAt: job.updatedAt,
			afterSave: () => alertAssigned(jobId, workerId),
		};
	},
});
