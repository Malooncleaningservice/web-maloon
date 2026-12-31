import { geocodeAddress } from '$lib/geo';
import {
	WriteError, agentWrite, checkNotStale, dateTime, nullable, number, oneOf, text,
} from '$lib/server/agent-writes';
import { alertJobChange } from '$lib/server/alerts';
import { lockJobAndWorker, moveAssignments } from '$lib/server/assignments';
import { toLocalIso } from '$lib/server/business-time';
import { VALID_STATUS_TRANSITIONS } from '$lib/server/job-status';

const CHANGES = ['scheduledDate', 'address', 'total', 'notesAppend', 'status'];

export const POST = agentWrite({
	action: 'job.update',
	entityType: 'job',
	fields: {
		jobId: text(191),
		scheduledDate: nullable(dateTime),
		address: text(191),
		total: number(0, 100000),
		notesAppend: text(2000),
		// Not "completed": that stays with the field team.
		status: oneOf('pending', 'in_progress', 'cancelled'),
	},
	required: ['jobId'],
	staleCheck: true,
	async prepare(input, dryRun) {
		if (!CHANGES.some(name => input[name] !== undefined)) {
			throw new WriteError(422, 'validation', `Give at least one change: ${CHANGES.join(', ')}`);
		}
		return input.address && !dryRun ? await geocodeAddress(input.address) : null;
	},
	async apply(tx, input, coords) {
		await lockJobAndWorker(tx, input.jobId);
		const job = await tx.job.findUnique({
			where: { id: input.jobId },
			select: {
				scheduledDate: true, address: true, total: true, notes: true, status: true, updatedAt: true,
				assignments: { select: { id: true }, take: 1 },
			},
		});
		if (!job) throw new WriteError(404, 'not_found', 'Job not found', 'jobId');
		checkNotStale(job.updatedAt, input);

		const data: Record<string, unknown> = {};
		const before: Record<string, unknown> = {};
		const after: Record<string, unknown> = {};
		const warnings: string[] = [];

		if (input.status !== undefined) {
			if (!VALID_STATUS_TRANSITIONS[job.status]?.includes(input.status)) {
				throw new WriteError(409, 'invalid_transition', `A job that is ${job.status} cannot become ${input.status}`, 'status');
			}
			data.status = after.status = input.status;
			data.completedAt = null;
			before.status = job.status;
		}
		if (input.total !== undefined) {
			data.total = after.total = input.total;
			before.total = job.total;
		}
		if (input.address !== undefined) {
			data.address = after.address = input.address;
			data.latitude = coords?.lat ?? null;
			data.longitude = coords?.lon ?? null;
			before.address = job.address;
		}
		if (input.notesAppend !== undefined) {
			data.notes = after.notes = job.notes ? `${job.notes}\n${input.notesAppend}` : input.notesAppend;
			before.notes = job.notes;
		}
		if (input.scheduledDate !== undefined) {
			const when: Date | null = input.scheduledDate;
			data.scheduledDate = when;
			after.scheduledDate = when && toLocalIso(when);
			before.scheduledDate = job.scheduledDate && toLocalIso(job.scheduledDate);
			warnings.push(...await moveAssignments(tx, input.jobId, job.scheduledDate, when));
		}
		if (job.assignments.length === 0) warnings.push('Job has no workers assigned');

		const updated = await tx.job.update({
			where: { id: input.jobId }, data, select: { updatedAt: true, status: true, scheduledDate: true },
		});
		// A dry run is rolled back, so Ada needs the value the job still has.
		return {
			entityId: input.jobId,
			before,
			after,
			warnings,
			updatedAt: input.dryRun ? job.updatedAt : updated.updatedAt,
			afterSave: () => alertJobChange(input.jobId, job, updated),
		};
	},
});
