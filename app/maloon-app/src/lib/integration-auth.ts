import { createHash, timingSafeEqual } from 'node:crypto';

// ---------------------------------------------------------------------------
// Service tokens for outside agents (separate from staff cookie sessions).
//
// Each integration has one token, held only in an environment variable.
// Deleting or replacing the variable revokes it. No variable means no access.
// ---------------------------------------------------------------------------

export type Integration = {
	/** Name written to the log on every call. */
	name: string;
	/** Environment variable holding the token. */
	tokenEnv: string;
	/** The only paths this integration can reach. */
	paths: readonly string[];
	/** Accepted calls per minute, per server process. */
	maxPerMinute: number;
};

export const AGENTSAM: Integration = {
	name: 'agentsam',
	tokenEnv: 'AGENTSAM_INTEGRATION_TOKEN',
	paths: [
		'/api/integrations/agentsam/snapshot',
		'/api/integrations/agentsam/changes',
	],
	maxPerMinute: 30,
};

/** Separate token, so that the read token can never change anything. */
export const AGENTSAM_WRITE: Integration = {
	name: 'agentsam-write',
	tokenEnv: 'AGENTSAM_INTEGRATION_WRITE_TOKEN',
	paths: [
		'/api/integrations/agentsam/write/status',
		'/api/integrations/agentsam/jobs/create',
		'/api/integrations/agentsam/jobs/update',
		'/api/integrations/agentsam/jobs/assign',
		'/api/integrations/agentsam/quotes/create-draft',
		'/api/integrations/agentsam/services/create',
		'/api/integrations/agentsam/services/update',
	],
	maxPerMinute: 20,
};

const INTEGRATIONS = [AGENTSAM, AGENTSAM_WRITE];
const MIN_TOKEN_LENGTH = 32;

/**
 * Exact match, so that a new route never skips the staff login by accident.
 * A path listed here must call `checkIntegrationCall` itself.
 */
export function isIntegrationPath(pathname: string): boolean {
	return INTEGRATIONS.some(i => i.paths.includes(pathname));
}

export type CallCheck = 'ok' | 'not_configured' | 'missing_token' | 'wrong_token' | 'rate_limited';

const recentCalls = new Map<string, number[]>();

export function checkIntegrationCall(integration: Integration, request: Request): CallCheck {
	const expected = tokenOf(integration);
	if (expected.length < MIN_TOKEN_LENGTH) return 'not_configured';
	// Two integrations sharing a token would give each the other's access.
	if (INTEGRATIONS.some(i => i !== integration && tokenOf(i) === expected)) return 'not_configured';

	const token = request.headers.get('authorization')?.match(/^Bearer +(\S+)$/i)?.[1];
	if (!token) return 'missing_token';
	// Hash both sides so the constant-time compare always gets equal lengths.
	if (!timingSafeEqual(sha256(token), sha256(expected))) return 'wrong_token';

	const now = Date.now();
	const calls = (recentCalls.get(integration.name) ?? []).filter(t => t > now - 60_000);
	recentCalls.set(integration.name, calls);
	if (calls.length >= integration.maxPerMinute) return 'rate_limited';
	calls.push(now);
	return 'ok';
}

function tokenOf(integration: Integration): string {
	return process.env[integration.tokenEnv]?.trim() ?? '';
}

function sha256(value: string): Buffer {
	return createHash('sha256').update(value).digest();
}

/** One JSON line per call. Never pass headers, tokens, response bodies or personal data. */
export function logIntegrationCall(
	integration: Integration,
	details: Record<string, string | number | Record<string, number>>
) {
	console.log(JSON.stringify({
		event: 'integration_call',
		integration: integration.name,
		at: new Date().toISOString(),
		...details,
	}));
}
