import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { AGENTSAM_WRITE, logIntegrationCall } from '$lib/integration-auth';
import { denyAgentWrite } from '$lib/server/agent-writes';

const ACTIONS = ['job.create', 'job.update', 'job.assign', 'quote.createDraft', 'service.create', 'service.update'];

/** Lets AgentSam check its write token without changing anything. */
export const GET: RequestHandler = async ({ request }) => {
	const denied = denyAgentWrite(request);
	const status = denied?.status ?? 200;
	logIntegrationCall(AGENTSAM_WRITE, { action: 'write.status', status, ...(denied ? { reason: denied.code } : {}) });
	return json(
		denied ? { ok: false, error: { code: denied.code, message: denied.message } } : { ok: true, actions: ACTIONS },
		{ status, headers: { 'Cache-Control': 'no-store', ...denied?.headers } }
	);
};
