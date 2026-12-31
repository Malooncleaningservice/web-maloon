import { prisma } from '$lib/prisma';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { apiHandler } from '$lib/api-error';

export const GET: RequestHandler = apiHandler(async ({ locals }) => {
	const workerId = locals.user?.workerId;
	if (!workerId) {
		return json({ error: 'Worker not found' }, { status: 403 });
	}

	const assignments = await prisma.jobAssignment.findMany({
		where: { workerId },
		include: {
			job: {
				include: {
					client: true,
					sections: {
						orderBy: { sortOrder: 'asc' },
						include: {
							tasks: {
								orderBy: { sortOrder: 'asc' },
								// Each url holds a whole image, too heavy for a list. One job at a time returns them.
								include: { photos: { omit: { url: true } } }
							}
						}
					},
					startWithTasks: { orderBy: { sortOrder: 'asc' } },
					// Workers see these: never return full Worker records (they hold W-9 data).
					assignments: { include: { worker: { select: { id: true, firstName: true, lastName: true } } } }
				}
			}
		},
		orderBy: { assignedAt: 'desc' }
	});

	const jobs = assignments.map((a) => a.job);
	return json(jobs);
});
