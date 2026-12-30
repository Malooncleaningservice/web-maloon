import { prisma } from '$lib/prisma';
import { workerName } from '$lib/server/worker-fields';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { apiHandler } from '$lib/api-error';

// Workers submit profile-change requests via /api/worker/profile-changes.
// This admin-only endpoint lists all pending/approved/rejected changes.

export const GET: RequestHandler = apiHandler(async ({ locals, url }) => {
	if (!locals.user || locals.user.role !== 'admin') {
		return json([], { status: 403 });
	}

	const workerId = url.searchParams.get('workerId');
	const status = url.searchParams.get('status');
	const where: Record<string, unknown> = {};
	if (status) where.status = status;
	if (workerId) {
		where.workerId = workerId;
	}

	const changes = await prisma.profileChange.findMany({
		where,
		include: { worker: workerName },
		orderBy: { requestedAt: 'desc' },
		take: 100
	});
	// The list for everyone says that W-9 details changed, but not to what.
	return json(workerId ? changes : changes.map((c: { field: string }) => c.field.startsWith('w9') ? { ...c, oldValue: null, newValue: null } : c));
});