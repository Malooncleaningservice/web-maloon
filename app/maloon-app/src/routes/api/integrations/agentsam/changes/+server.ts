import { prisma } from '$lib/prisma';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { AGENTSAM, checkIntegrationCall, logIntegrationCall } from '$lib/integration-auth';
import { redact } from '$lib/server/agent-writes';
import { toLocalIso } from '$lib/server/business-time';

// What Ada changed recently, for Ada. Uses the read token. Addresses and notes
// are redacted, because the answer reaches her AI provider.

export const GET: RequestHandler = async ({ request, url }) => {
	const respond = (status: number, body: unknown, reason?: string, headers: Record<string, string> = {}) => {
		logIntegrationCall(AGENTSAM, { action: 'changes.read', status, ...(reason ? { reason } : {}) });
		return json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
	};

	const check = checkIntegrationCall(AGENTSAM, request);
	if (check === 'not_configured') return respond(503, { error: 'Integration not configured' }, check);
	if (check === 'rate_limited') return respond(429, { error: 'Too many requests' }, check, { 'Retry-After': '60' });
	if (check !== 'ok') return respond(401, { error: 'Unauthorized' }, check, { 'WWW-Authenticate': 'Bearer' });

	const limit = Number(url.searchParams.get('limit') ?? 50);
	const sinceParam = url.searchParams.get('since');
	const since = sinceParam ? new Date(sinceParam) : null;
	if (!Number.isInteger(limit) || limit < 1 || limit > 200) return respond(422, { error: 'limit must be 1 to 200' }, 'validation');
	if (since && isNaN(since.getTime())) return respond(422, { error: 'since must be an ISO 8601 date' }, 'validation');

	try {
		const rows = await prisma.agentChange.findMany({
			where: { integration: 'agentsam', ...(since ? { createdAt: { gte: since } } : {}) },
			orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
			take: limit,
			select: {
				id: true, createdAt: true, action: true, entityType: true, entityId: true, outcome: true,
				errorCode: true, reason: true, approvalId: true, before: true, after: true,
			},
		});
		return respond(200, {
			changes: rows.map((row: any) => ({
				...row,
				createdAt: toLocalIso(row.createdAt),
				before: redact(row.before),
				after: redact(row.after),
			})),
		});
	} catch (err) {
		console.error('[API] agentsam changes:', err instanceof Error ? err.message : err);
		return respond(500, { error: 'Internal Server Error' }, 'error');
	}
};
