import { translate, type Lang } from '$lib/i18n/translate';
import { prisma } from '$lib/prisma';
import { describeWhen, localDay, startOfDay } from '$lib/server/business-time';
import { sendAlert, type AlertText } from '$lib/server/push';

// Who hears about what. Each function starts the work and returns straight away:
// alerts are extra, so they never hold up or undo the change they describe.

type JobState = { status: string; scheduledDate: Date | null };
type Actor = App.Locals['user'];

const isOpen = (status: string) => status === 'pending' || status === 'in_progress';
/** Tidying up old jobs should not wake anyone. */
const isCurrent = (when: Date | null) => !when || when >= startOfDay(localDay(new Date()));
const whenLine = (lang: Lang, when: Date | null) => (when ? describeWhen(when, lang) : translate(lang, 'No date yet'));
const named = (lang: Lang, title: string, name: string) => `${translate(lang, title)}: ${name}`;

function inBackground(work: () => Promise<void>) {
	work().catch(err => console.error('[alerts]', err instanceof Error ? err.message : err));
}

// --- Workers ---------------------------------------------------------------

async function toWorkers(workerIds: string[], alert: AlertText) {
	const users: { id: string }[] = await prisma.user.findMany({
		where: { workerId: { in: workerIds }, worker: { status: 'active' } },
		select: { id: true },
	});
	await sendAlert('worker', users.map(u => u.id), alert);
}

export function alertAssigned(jobId: string, workerId: string) {
	inBackground(async () => {
		const job = await prisma.job.findUnique({
			where: { id: jobId },
			select: { clientName: true, status: true, scheduledDate: true },
		});
		if (!job || !isOpen(job.status) || !isCurrent(job.scheduledDate)) return;
		await toWorkers([workerId], lang => ({ title: named(lang, 'New job', job.clientName), body: whenLine(lang, job.scheduledDate), open: `/job/${jobId}` }));
	});
}

/** For the worker this is a cancelled job, whoever else is still on it. */
export function alertUnassigned(jobId: string, workerId: string) {
	inBackground(async () => {
		const job = await prisma.job.findUnique({
			where: { id: jobId },
			select: { clientName: true, status: true, scheduledDate: true },
		});
		if (!job || !isOpen(job.status) || !isCurrent(job.scheduledDate)) return;
		await toWorkers([workerId], lang => ({ title: named(lang, 'You’re off this job', job.clientName), body: whenLine(lang, job.scheduledDate) }));
	});
}

/** Tells the crew if a saved job was cancelled, put back on, or moved. */
export function alertJobChange(jobId: string, before: JobState, after: JobState) {
	const moved = before.scheduledDate?.getTime() !== after.scheduledDate?.getTime();
	let title: string;
	if (isOpen(before.status) && after.status === 'cancelled') title = 'Job cancelled';
	else if (before.status === 'cancelled' && isOpen(after.status)) title = 'Job back on';
	else if (moved && isOpen(after.status)) title = 'New time';
	else return;
	if (!isCurrent(after.scheduledDate) && !isCurrent(before.scheduledDate)) return;

	inBackground(async () => {
		const job = await prisma.job.findUnique({
			where: { id: jobId },
			select: { clientName: true, assignments: { select: { workerId: true } } },
		});
		if (!job) return;
		await toWorkers(job.assignments.map((a: { workerId: string }) => a.workerId), lang => ({
			title: named(lang, title, job.clientName),
			body: whenLine(lang, after.scheduledDate),
			open: `/job/${jobId}`,
		}));
	});
}

export function alertJobDeleted(job: JobState & { clientName: string; assignments: { workerId: string }[] }) {
	if (!isOpen(job.status) || !isCurrent(job.scheduledDate)) return;
	inBackground(() => toWorkers(job.assignments.map(a => a.workerId), lang => ({
		title: named(lang, 'Job cancelled', job.clientName),
		body: whenLine(lang, job.scheduledDate),
	})));
}

// --- Office ----------------------------------------------------------------

async function toOffice(alert: AlertText, except?: Actor) {
	const users: { id: string }[] = await prisma.user.findMany({ where: { role: 'admin' }, select: { id: true } });
	await sendAlert('admin', users.map(u => u.id).filter(id => id !== except?.id), alert);
}

/** The person who finished the job is not told about it. */
export function alertJobFinished(jobId: string, by: Actor) {
	inBackground(async () => {
		const job = await prisma.job.findUnique({ where: { id: jobId }, select: { clientName: true } });
		if (!job) return;
		await toOffice(lang => ({
			title: named(lang, 'Job finished', job.clientName),
			body: by?.displayName ? translate(lang, 'Marked complete by {name}', { name: by.displayName }) : undefined,
			open: `/job/${jobId}`,
		}), by);
	});
}

export function alertProfileRequest(workerId: string, kind: 'name' | 'w9') {
	inBackground(async () => {
		const worker = await prisma.worker.findUnique({ where: { id: workerId }, select: { firstName: true, lastName: true } });
		if (!worker) return;
		await toOffice(lang => ({
			title: translate(lang, kind === 'w9' ? 'W-9 waiting for your review' : 'Name change waiting for approval'),
			body: `${worker.firstName} ${worker.lastName}`,
			open: '/crew',
			// W-9 details are sent one field at a time, so keep them to one alert.
			replaces: `${kind}-${workerId}`,
		}));
	});
}

// --- Ada -------------------------------------------------------------------

type AdaChange = { entityId: string; after: Record<string, unknown> };

const CHANGED: Record<string, string> = { scheduledDate: 'time', address: 'address', total: 'price', notes: 'notes', status: 'status' };

/** Tells the office that a change by Ada was saved. Says what changed, not the details. */
export function alertAdaChange(action: string, { entityId, after }: AdaChange) {
	inBackground(async () => {
		const alert = await describeAdaChange(action, entityId, after);
		if (alert) await toOffice(alert);
	});
}

async function describeAdaChange(action: string, entityId: string, after: Record<string, any>): Promise<AlertText | null> {
	const jobId: string = action === 'job.assign' ? after.jobId : entityId;
	const job = action.startsWith('job.')
		? await prisma.job.findUnique({ where: { id: jobId }, select: { clientName: true, scheduledDate: true } })
		: null;
	const open = `/job/${jobId}`;

	switch (action) {
		case 'job.create':
			return job && (lang => ({ title: translate(lang, 'Ada added a job'), body: `${job.clientName}. ${whenLine(lang, job.scheduledDate)}`, open }));
		case 'job.update': {
			if (!job) return null;
			const cancelled = after.status === 'cancelled';
			const fields = Object.keys(after).filter(name => !(cancelled && name === 'status')).map(name => CHANGED[name] ?? name);
			return lang => ({
				title: translate(lang, cancelled ? 'Ada cancelled a job' : 'Ada changed a job'),
				body: fields.length
					? `${job.clientName}. ${translate(lang, 'Changed')}: ${fields.map(f => translate(lang, f)).join(', ')}`
					: job.clientName,
				open,
			});
		}
		case 'job.assign': {
			const worker = await prisma.worker.findUnique({ where: { id: after.workerId }, select: { firstName: true, lastName: true } });
			return job && worker && (lang => ({
				title: translate(lang, 'Ada assigned {name}', { name: `${worker.firstName} ${worker.lastName}` }),
				body: `${job.clientName}. ${whenLine(lang, job.scheduledDate)}`,
				open,
			}));
		}
		case 'quote.createDraft':
			return lang => ({ title: translate(lang, 'Ada drafted a quote'), body: after.client?.name, open: '/quotes' });
		case 'service.create':
		case 'service.update': {
			const service = await prisma.lineItem.findUnique({ where: { id: entityId }, select: { name: true } });
			return service && (lang => ({ title: translate(lang, action === 'service.create' ? 'Ada added a service' : 'Ada changed a service'), body: service.name }));
		}
		default:
			return lang => ({ title: translate(lang, 'Ada made a change in Indigo') });
	}
}
