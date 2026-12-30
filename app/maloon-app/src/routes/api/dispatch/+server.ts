import { prisma } from '$lib/prisma';
import { addDays, dayOfWeek, isDay, localDay, startOfDay } from '$lib/server/business-time';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { apiHandler } from '$lib/api-error';

export const GET: RequestHandler = apiHandler(async ({ url }) => {
	const dateParam = url.searchParams.get('date');
	const weekStart = url.searchParams.get('weekStart');
	const statusFilter = url.searchParams.get('status');

	const isWeekView = !!weekStart;
	const anchorDate = weekStart || dateParam || localDay(new Date());
	if (!isDay(anchorDate)) return json({ error: 'Invalid date' }, { status: 400 });
	const endDate = addDays(anchorDate, isWeekView ? 7 : 1);
	const range = { start: startOfDay(anchorDate), end: startOfDay(endDate) };

	const jobWhere: any = {
		scheduledDate: { gte: range.start, lt: range.end },
	};
	if (statusFilter && statusFilter !== 'all') {
		if (statusFilter === 'unassigned') {
			// Jobs with no worker assignments. Prisma's `none` filter on a relation.
			jobWhere.assignments = { none: {} };
		} else {
			jobWhere.status = statusFilter;
		}
	}

	const jobInclude = {
		assignments: {
			include: { worker: { select: { id: true, firstName: true, lastName: true } } }
		}
	};

	const [jobs, activeWorkers] = await Promise.all([
		prisma.job.findMany({
			where: jobWhere,
			include: jobInclude,
			orderBy: { scheduledDate: 'asc' },
		}),
		prisma.worker.findMany({
			where: { status: 'active' },
			include: {
				availability: true,
				assignments: {
					where: {
						job: { scheduledDate: { gte: range.start, lt: range.end } },
					},
					include: {
						job: { select: { id: true, clientName: true, address: true, scheduledDate: true, status: true } }
					}
				}
			},
		}),
	]);

	const dow = dayOfWeek(anchorDate);

	const summary = {
		totalJobs: jobs.length,
		pendingCount: jobs.filter(j => j.status === 'pending').length,
		inProgressCount: jobs.filter(j => j.status === 'in_progress').length,
		completedCount: jobs.filter(j => j.status === 'completed').length,
		assignedCount: jobs.filter(j => j.assignments.length > 0).length,
		unassignedCount: jobs.filter(j => j.assignments.length === 0).length,
		estimatedRevenue: jobs.reduce((sum, j) => sum + (j.total || 0), 0),
	};

	const workers = activeWorkers.map(w => ({
		id: w.id,
		firstName: w.firstName,
		lastName: w.lastName,
		assignments: w.assignments.map(a => ({
			id: a.id,
			jobId: a.job.id,
			clientName: a.job.clientName,
			address: a.job.address,
			status: a.job.status,
			scheduledDate: a.scheduledDate || a.job.scheduledDate,
		})),
		availability: w.availability
			.filter(a => isWeekView || a.dayOfWeek === dow)
			.map(a => ({ dayOfWeek: a.dayOfWeek, startTime: a.startTime, endTime: a.endTime })),
	}));

	let days: Array<{ date: string; label: string; jobs: typeof jobs }> | undefined;
	if (isWeekView) {
		const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
		days = [];
		for (let i = 0; i < 7; i++) {
			const dateStr = addDays(anchorDate, i);
			const [, month, dayOfMonth] = dateStr.split('-').map(Number);

			days.push({
				date: dateStr,
				label: `${dayLabels[dayOfWeek(dateStr)]} ${month}/${dayOfMonth}`,
				jobs: jobs.filter(j => j.scheduledDate && localDay(j.scheduledDate) === dateStr),
			});
		}
	}

	return json({
		view: isWeekView ? 'week' : 'day',
		date: anchorDate,
		weekRange: isWeekView
			? { start: anchorDate, end: endDate }
			: undefined,
		jobs,
		workers,
		summary,
		days,
	});
});
