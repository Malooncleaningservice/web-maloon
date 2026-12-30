import { prisma } from '$lib/prisma';
import type { PageServerLoad } from './$types';

const PAGE_SIZE = 50;

// Admins only: '/admin' is in ADMIN_ROUTES in hooks.server.ts.
export const load: PageServerLoad = async ({ url }) => {
	const page = Math.max(1, Math.trunc(Number(url.searchParams.get('page'))) || 1);
	const rows = await prisma.agentChange.findMany({
		orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
		skip: (page - 1) * PAGE_SIZE,
		take: PAGE_SIZE + 1,
		select: {
			id: true, createdAt: true, action: true, entityType: true, entityId: true,
			outcome: true, errorCode: true, reason: true, before: true, after: true,
		},
	});
	return { page, hasMore: rows.length > PAGE_SIZE, changes: rows.slice(0, PAGE_SIZE) };
};
