import { createHash, randomUUID } from 'node:crypto';
import { json, type RequestHandler } from '@sveltejs/kit';
import { prisma } from '$lib/prisma';
import { AGENTSAM_WRITE, checkIntegrationCall, logIntegrationCall } from '$lib/integration-auth';
import { alertAdaChange } from '$lib/server/alerts';
import { configuredTimeZone, isDay, parseDateTime } from '$lib/server/business-time';

// ---------------------------------------------------------------------------
// Shared handling for the changes the AgentSam agent (Ada) may make.
//
// Each route gives `agentWrite` its fields and an `apply` function. This file
// does the rest: token, size, unknown fields, retries, dry runs and the change
// log. A person approves each change in AgentSam, but nothing here relies on it.
//
// What goes back to Ada reaches her AI provider, so addresses and notes are
// only ever reported as changed. Put them in `before` and `after` as normal:
// `redact` replaces them on the way out, and the change log keeps them.
// ---------------------------------------------------------------------------

const MAX_BODY_BYTES = 32 * 1024;
const PRIVATE_FIELDS = ['address', 'notes'];
const NO_STORE = { 'Cache-Control': 'no-store' };

export class WriteError extends Error {
	constructor(
		readonly status: 404 | 409 | 422,
		readonly code: string,
		message: string,
		readonly field?: string,
		readonly extra: Record<string, unknown> = {}
	) {
		super(message);
	}
}

const invalid = (field: string, message: string) => new WriteError(422, 'validation', message, field);

// --- Fields ----------------------------------------------------------------

/** Returns the cleaned value, or throws. Not called for a missing field. */
type Field = (value: unknown, name: string) => unknown;

export const text = (max: number): Field => (value, name) => {
	const trimmed = typeof value === 'string' ? value.trim() : '';
	if (!trimmed || trimmed.length > max) throw invalid(name, `${name} must be text of 1 to ${max} characters`);
	return trimmed;
};

export const number = (min: number, max: number, integer = false): Field => (value, name) => {
	if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
		throw invalid(name, `${name} must be a ${integer ? 'whole ' : ''}number from ${min} to ${max}`);
	}
	return value;
};

export const boolean: Field = (value, name) => {
	if (typeof value !== 'boolean') throw invalid(name, `${name} must be true or false`);
	return value;
};

export const oneOf = (...options: string[]): Field => (value, name) => {
	if (!options.includes(value as string)) throw invalid(name, `${name} must be one of: ${options.join(', ')}`);
	return value;
};

/** A date, or a date and time. Without an offset it is in the business time zone. */
export const dateTime: Field = (value, name) => {
	const match = typeof value === 'string' &&
		value.match(/^(\d{4}-\d{2}-\d{2})(T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/);
	// The round trip refuses days that do not exist, such as 2027-02-30.
	const day = match && match[1];
	if (!day || !isDay(day) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) {
		throw invalid(name, `${name} must be a date such as 2027-01-04 or 2027-01-04T09:00`);
	}
	const parsed = parseDateTime(value as string);
	if (isNaN(parsed.getTime())) throw invalid(name, `${name} is not a valid date`);
	return parsed;
};

/** The exact `updatedAt` Ada was given for the record. */
export const timestamp: Field = (value, name) => {
	const parsed = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/.test(value) ? new Date(value) : null;
	if (!parsed || isNaN(parsed.getTime())) throw invalid(name, `${name} must be the updatedAt value of the record`);
	return parsed;
};

export const nullable = (field: Field): Field => (value, name) => (value === null ? null : field(value, name));

export const object = (fields: Record<string, Field>, required: string[] = []): Field => (value, name) => {
	if (!isPlainObject(value)) throw invalid(name, `${name} must be an object`);
	return readFields(value, fields, required, `${name}.`);
};

export const list = (field: Field, max: number): Field => (value, name) => {
	if (!Array.isArray(value) || value.length > max) throw invalid(name, `${name} must be a list of at most ${max}`);
	return value.map((item, i) => field(item, `${name}[${i}]`));
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readFields(body: Record<string, unknown>, fields: Record<string, Field>, required: string[], prefix = '') {
	for (const name of Object.keys(body)) {
		if (!Object.hasOwn(fields, name)) {
			throw new WriteError(422, 'unknown_field', 'This field is not accepted', `${prefix}${name}`.slice(0, 100));
		}
	}
	for (const name of required) {
		if (body[name] === undefined) throw invalid(`${prefix}${name}`, `${prefix}${name} is required`);
	}
	const result: Record<string, any> = {};
	for (const [name, field] of Object.entries(fields)) {
		if (body[name] !== undefined) result[name] = field(body[name], `${prefix}${name}`);
	}
	return result;
}

// --- The handler -----------------------------------------------------------

export type WriteResult = {
	entityId: string;
	before: Record<string, unknown> | null;
	after: Record<string, unknown>;
	warnings?: string[];
	/** The record's `updatedAt`, for Ada to send as `expectedUpdatedAt`. */
	updatedAt?: Date;
	/** Runs once the change is saved. Never for a dry run or a retry. Must not throw. */
	afterSave?: () => void;
};

type Input = Record<string, any>;

export type WriteAction = {
	action: string;
	entityType: 'job' | 'assignment' | 'quote' | 'service';
	fields: Record<string, Field>;
	required?: string[];
	/** Requires `expectedUpdatedAt`, except in a dry run, which is where Ada gets it. */
	staleCheck?: boolean;
	/** Slow or outside work, such as geocoding, that must not run in the transaction. */
	prepare?: (input: Input, dryRun: boolean) => Promise<unknown>;
	/** Makes the change. A dry run calls it too, and is then rolled back. */
	apply: (tx: any, input: Input, prepared: any) => Promise<WriteResult>;
};

/** Thrown to roll back a dry run once it has shown what would change. */
class DryRunDone extends Error {
	constructor(readonly result: WriteResult) {
		super('dry run');
	}
}

export function agentWrite(definition: WriteAction): RequestHandler {
	const { action, entityType, staleCheck } = definition;
	const fields: Record<string, Field> = {
		...definition.fields,
		reason: text(500),
		dryRun: boolean,
		...(staleCheck ? { expectedUpdatedAt: timestamp } : {}),
	};
	const successStatus = action.endsWith('.update') ? 200 : 201;

	return async ({ request }) => {
		const started = Date.now();
		const respond = (status: number, body: unknown, log: Record<string, string> = {}, headers: Record<string, string> = {}) => {
			logIntegrationCall(AGENTSAM_WRITE, { action, status, ms: Date.now() - started, ...log });
			return json(body, { status, headers: { ...NO_STORE, ...headers } });
		};
		const refuse = (status: number, code: string, message: string, headers?: Record<string, string>) =>
			respond(status, { ok: false, error: { code, message } }, { reason: code }, headers);

		// Refusals up to here are not written to the change log, so that a caller
		// stuck in a loop cannot fill it.
		const denied = denyAgentWrite(request);
		if (denied) return refuse(denied.status, denied.code, denied.message, denied.headers);

		const raw = await request.text();
		if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return refuse(413, 'too_large', 'The request is too large');

		let body: unknown;
		try {
			body = JSON.parse(raw);
		} catch {
			body = null;
		}
		const given = isPlainObject(body) ? body : {};
		const dryRun = given.dryRun === true;
		const header = request.headers.get('idempotency-key')?.trim() ?? '';
		const key = header.length >= 8 && header.length <= 128 ? header : null;
		const requestHash = createHash('sha256').update(canonical({ action, body })).digest('hex');

		const record = (data: Record<string, unknown>) => ({
			integration: 'agentsam',
			action,
			entityType,
			reason: typeof given.reason === 'string' ? given.reason.slice(0, 500) : '',
			approvalId: request.headers.get('x-agentsam-approval')?.trim().slice(0, 128) || null,
			idempotencyKey: key,
			requestHash,
			request: Object.fromEntries(Object.entries(given).filter(([name]) => Object.hasOwn(fields, name))),
			...data,
		});
		const recordProblem = async (outcome: 'rejected' | 'failed', errorCode: string) => {
			if (dryRun) return;
			await prisma.agentChange.create({ data: record({ outcome, errorCode }) })
				.catch((err: unknown) => console.error('[agent-writes] change log:', messageOf(err)));
		};
		/** The first response, if this key has already made its change. */
		const replay = async () => {
			if (!key || dryRun) return null;
			const done = await prisma.agentChange.findUnique({ where: { appliedKey: key } });
			if (!done) return null;
			if (done.requestHash !== requestHash) throw keyConflict();
			return respond(successStatus, { ...done.response, replayed: true }, { reason: 'replayed' });
		};

		try {
			if (!isPlainObject(body)) throw invalid('body', 'The request must be a JSON object');
			if (!dryRun && !key) throw invalid('Idempotency-Key', 'The Idempotency-Key header must be 8 to 128 characters');

			const replayed = await replay();
			if (replayed) return replayed;
			if (key && !dryRun) await checkKeyMatches(key, requestHash);

			const input = readFields(body, fields, [
				'reason',
				...(definition.required ?? []),
				...(staleCheck && !dryRun ? ['expectedUpdatedAt'] : []),
			]);
			const prepared = await definition.prepare?.(input, dryRun);

			const changeId = randomUUID();
			const describe = (result: WriteResult) => ({
				ok: true,
				dryRun,
				replayed: false,
				...(dryRun ? {} : { changeId }),
				action,
				entity: { type: entityType, id: dryRun && !result.before ? null : result.entityId },
				before: redact(result.before),
				after: redact(result.after),
				...(result.updatedAt ? { updatedAt: result.updatedAt.toISOString() } : {}),
				warnings: result.warnings ?? [],
			});

			const result = await inTransaction(async tx => {
				const applied = await definition.apply(tx, input, prepared);
				if (dryRun) throw new DryRunDone(applied);
				await tx.agentChange.create({
					data: record({
						id: changeId,
						outcome: 'applied',
						appliedKey: key,
						entityId: applied.entityId,
						before: applied.before ?? undefined,
						after: applied.after,
						response: describe(applied),
					}),
				});
				return applied;
			}).catch(err => {
				if (err instanceof DryRunDone) return err.result;
				throw err;
			});
			if (!dryRun) {
				alertAdaChange(action, result);
				result.afterSave?.();
			}
			return respond(dryRun ? 200 : successStatus, describe(result), dryRun ? { reason: 'dry_run' } : {});
		} catch (caught) {
			let err = caught;
			try {
				// A twin of this call may have won the race, which can surface here as
				// a duplicate key, a stale record or an existing assignment.
				const replayed = await replay();
				if (replayed) return replayed;
			} catch (again) {
				if (again instanceof WriteError) err = again;
			}
			if (err instanceof WriteError) {
				await recordProblem('rejected', err.code);
				return respond(
					err.status,
					{ ok: false, error: { code: err.code, message: err.message, ...(err.field ? { field: err.field } : {}), ...err.extra } },
					{ reason: err.code }
				);
			}
			console.error(`[agent-writes] ${action}:`, messageOf(err));
			await recordProblem('failed', 'internal');
			return refuse(500, 'internal', 'Indigo could not make this change');
		}
	};
}

/** Why this caller may not use the write routes, or null if it may. */
export function denyAgentWrite(request: Request): { status: number; code: string; message: string; headers: Record<string, string> } | null {
	const check = checkIntegrationCall(AGENTSAM_WRITE, request);
	if (check === 'not_configured' || !configuredTimeZone) {
		return { status: 503, code: 'not_configured', message: 'Changes from Ada are not set up in Indigo', headers: {} };
	}
	if (check === 'rate_limited') {
		return { status: 429, code: 'rate_limited', message: 'Too many requests', headers: { 'Retry-After': '60' } };
	}
	if (check !== 'ok') {
		return { status: 401, code: 'unauthorized', message: 'Unauthorized', headers: { 'WWW-Authenticate': 'Bearer' } };
	}
	return null;
}

/** Hides private text while still saying that it is part of the change. */
export function redact(values: unknown): Record<string, unknown> | null {
	if (!isPlainObject(values)) return null;
	return Object.fromEntries(
		Object.entries(values).map(([name, value]) =>
			PRIVATE_FIELDS.includes(name) && value !== null ? [name, { changed: true }] : [name, value]
		)
	);
}

export function checkNotStale(updatedAt: Date, input: Input) {
	if (input.expectedUpdatedAt && input.expectedUpdatedAt.getTime() !== updatedAt.getTime()) {
		throw new WriteError(409, 'stale', 'This record changed after Ada last read it. Preview the change again.', 'expectedUpdatedAt');
	}
}

export async function businessId(tx: any): Promise<string> {
	const business = await tx.business.findFirst({ select: { id: true } })
		?? await tx.business.create({ data: { name: 'Indigo', slug: 'indigo' }, select: { id: true } });
	return business.id;
}

const keyConflict = () =>
	new WriteError(409, 'idempotency_conflict', 'This approval was already used for a different change', 'Idempotency-Key');

/** A key belongs to the first request that used it, even if that was refused. */
async function checkKeyMatches(key: string, requestHash: string) {
	const first = await prisma.agentChange.findFirst({
		where: { idempotencyKey: key, OR: [{ errorCode: null }, { errorCode: { not: 'idempotency_conflict' } }] },
		orderBy: { createdAt: 'asc' },
		select: { requestHash: true },
	});
	if (first && first.requestHash !== requestHash) throw keyConflict();
}

/** Tries again when the database picked this call to end a deadlock. */
async function inTransaction<T>(work: (tx: any) => Promise<T>): Promise<T> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await prisma.$transaction(work, { maxWait: 5000, timeout: 10000 });
		} catch (err) {
			if (attempt >= 3 || (err as { code?: string })?.code !== 'P2034') throw err;
		}
	}
}

/** JSON with sorted keys, so that field order does not change the hash. */
function canonical(value: unknown): string {
	return JSON.stringify(value, (_key, v) =>
		isPlainObject(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v
	);
}

function messageOf(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}
