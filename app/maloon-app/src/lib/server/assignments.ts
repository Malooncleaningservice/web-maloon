import { addDays, dayOfWeek, localDay, localMinutes, startOfDay, toLocalIso } from '$lib/server/business-time';

// Rules for putting a worker on a job, shared by the staff route and the
// AgentSam (Ada) route so that the two cannot drift apart.

const TWO_HOURS = 120 * 60 * 1000;

export type AssignmentProblem =
	| {
			code: 'schedule_conflict';
			message: string;
			conflict: { jobId: string; clientName: string; scheduledDate: Date };
	  }
	| {
			code: 'not_available';
			message: string;
			availability: { dayOfWeek: number; startTime: string; endTime: string }[];
	  };

type OtherAssignment = {
	scheduledDate: Date | null;
	job: { id: string; clientName: string; scheduledDate: Date | null };
};

/**
 * Locks rows until the transaction ends, so that two calls cannot both pass the
 * checks. Call it before any other read in the transaction, job first.
 */
export async function lockJobAndWorker(tx: any, jobId: string, workerId?: string) {
	await tx.$queryRaw`SELECT id FROM Job WHERE id = ${jobId} FOR UPDATE`;
	if (workerId) await tx.$queryRaw`SELECT id FROM Worker WHERE id = ${workerId} FOR UPDATE`;
}

/** The first thing that stops this worker taking the job at `when`, or null. */
export async function findAssignmentProblem(
	db: any,
	{ jobId, workerId, when }: { jobId: string; workerId: string; when: Date }
): Promise<AssignmentProblem | null> {
	const day = localDay(when);
	const onDay = { gte: startOfDay(day), lt: startOfDay(addDays(day, 1)) };
	// Local midnight means "this day, no time yet".
	const minutes = localMinutes(when);

	const others: OtherAssignment[] = await db.jobAssignment.findMany({
		where: {
			workerId,
			jobId: { not: jobId },
			job: { status: { not: 'cancelled' } },
			OR: [
				{ scheduledDate: onDay },
				{ scheduledDate: null, job: { scheduledDate: onDay } },
			],
		},
		select: {
			scheduledDate: true,
			job: { select: { id: true, clientName: true, scheduledDate: true } },
		},
	});

	for (const other of others) {
		const otherWhen = (other.scheduledDate ?? other.job.scheduledDate)!;
		const bothTimed = minutes > 0 && localMinutes(otherWhen) > 0;
		if (bothTimed && Math.abs(when.getTime() - otherWhen.getTime()) >= TWO_HOURS) continue;
		return {
			code: 'schedule_conflict',
			message: bothTimed
				? 'Worker has another job within 2 hours of this time'
				: 'Worker already assigned to another job on this date',
			conflict: { jobId: other.job.id, clientName: other.job.clientName, scheduledDate: otherWhen },
		};
	}

	const all: { dayOfWeek: number; startTime: string; endTime: string }[] =
		await db.workerAvailability.findMany({
			where: { workerId, dayOfWeek: dayOfWeek(day) },
			select: { dayOfWeek: true, startTime: true, endTime: true },
		});
	const toMinutes = (time: string) => {
		const [h, m] = time.split(':').map(Number);
		return h * 60 + m;
	};
	if (
		all.length > 0 && minutes > 0 &&
		!all.some(a => minutes >= toMinutes(a.startTime) && minutes <= toMinutes(a.endTime))
	) {
		return {
			code: 'not_available',
			message: 'Worker is not available at this time on this day',
			availability: all,
		};
	}
	return null;
}

/**
 * Moves a job's assignments along with its date. Dispatch shows the
 * assignment's date and the worker's page shows the job's, so assignments that
 * matched the old date follow it. Ones with their own time stay where they are.
 * Returns plain sentences about anything a person should look at.
 */
export async function moveAssignments(tx: any, jobId: string, from: Date | null, to: Date | null): Promise<string[]> {
	const assignments: { id: string; workerId: string; scheduledDate: Date | null; worker: { firstName: string } }[] =
		await tx.jobAssignment.findMany({
			where: { jobId },
			select: { id: true, workerId: true, scheduledDate: true, worker: { select: { firstName: true } } },
			orderBy: { assignedAt: 'asc' },
		});
	const warnings: string[] = [];
	for (const a of assignments) {
		if (a.scheduledDate && a.scheduledDate.getTime() !== from?.getTime()) {
			warnings.push(`${a.worker.firstName}'s assignment keeps its own time, ${describeTime(a.scheduledDate)}`);
			continue;
		}
		await tx.jobAssignment.update({ where: { id: a.id }, data: { scheduledDate: to } });
		const problem = to && await findAssignmentProblem(tx, { jobId, workerId: a.workerId, when: to });
		if (problem) warnings.push(`${a.worker.firstName}: ${problem.message}`);
	}
	return warnings;
}

/** Local time for people, such as "2027-01-05 13:00". */
function describeTime(date: Date): string {
	return toLocalIso(date).slice(0, 16).replace('T', ' ');
}
