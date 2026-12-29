import { prisma } from '$lib/prisma';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { AGENTSAM, checkIntegrationCall, logIntegrationCall } from '$lib/integration-auth';

// Read-only snapshot for the AgentSam agent (Ada).
//
// The result is stored by AgentSam and sent to its AI provider. Every query
// names its fields with `select`: do not switch to `include` or return whole
// records, because Worker holds W-9 tax IDs and files. Contact details, street
// addresses and free-text notes are left out on purpose.
//
// AgentSam requires schemaVersion, generatedAt, timeZone, business, quotes,
// jobs, workers and services, and refuses bodies over 512,000 bytes.

const SCHEMA_VERSION = 1;
const MAX_BYTES = 500_000;
const LIMITS = { quotes: 200, jobs: 300, clients: 1000, workers: 300, services: 200 };
const PAST_DAYS = 7;
const FUTURE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const NO_STORE = { 'Cache-Control': 'no-store' };

// $lib/prisma is untyped, so the selected rows are typed here.
type Named = { id: string; name: string };
type QuoteItems = { quoteLineItems: { name: string }[]; quoteAddons: { name: string }[] };
type QuoteRow = QuoteItems & {
	id: string; status: string; createdAt: Date; total: number;
	clientName: string | null; client: Named | null;
};
type JobRow = {
	id: string; status: string; scheduledDate: Date | null; address: string;
	clientName: string; client: Named | null; quoteId: string | null; quote: QuoteItems | null;
	assignments: { workerId: string; scheduledDate: Date | null }[];
};
type WorkerRow = {
	id: string; firstName: string; lastName: string; role: string;
	availability: { dayOfWeek: number; startTime: string; endTime: string }[];
};
type ServiceRow = {
	id: string; name: string; description: string | null; basePrice: number; hasSizeMod: boolean;
	sizeSmall: number | null; sizeMedium: number | null; sizeLarge: number | null; isActive: boolean;
};

export const GET: RequestHandler = async ({ request }) => {
	const started = Date.now();
	const respond = (
		status: number,
		body: unknown,
		log: Record<string, string | number | Record<string, number>> = {},
		headers: Record<string, string> = {}
	) => {
		logIntegrationCall(AGENTSAM, { action: 'snapshot.read', status, ms: Date.now() - started, ...log });
		return json(body, { status, headers: { ...NO_STORE, ...headers } });
	};

	const timeZone = process.env.AGENTSAM_BUSINESS_TIMEZONE?.trim() ?? '';
	const check = checkIntegrationCall(AGENTSAM, request);
	if (check === 'not_configured' || !isTimeZone(timeZone)) {
		return respond(503, { error: 'Integration not configured' }, { reason: 'not_configured' });
	}
	if (check === 'rate_limited') {
		return respond(429, { error: 'Too many requests' }, { reason: check }, { 'Retry-After': '60' });
	}
	if (check !== 'ok') {
		return respond(401, { error: 'Unauthorized' }, { reason: check }, { 'WWW-Authenticate': 'Bearer' });
	}

	try {
		const snapshot = await buildSnapshot(new Date(started), timeZone);
		const bytes = Buffer.byteLength(JSON.stringify(snapshot));
		if (bytes > MAX_BYTES) {
			return respond(500, { error: 'Snapshot too large' }, { reason: 'too_large', bytes });
		}
		return respond(200, snapshot, {
			bytes,
			counts: {
				quotes: snapshot.quotes.length,
				jobs: snapshot.jobs.length,
				clients: snapshot.clients.length,
				workers: snapshot.workers.length,
				services: snapshot.services.length,
				dispatch: snapshot.dispatch.length,
			},
		});
	} catch (err) {
		// Keep database details in our log, not in the response.
		console.error('[API] agentsam snapshot:', err instanceof Error ? err.message : err);
		return respond(500, { error: 'Internal Server Error' }, { reason: 'error' });
	}
};

async function buildSnapshot(now: Date, timeZone: string) {
	const local = (d: Date | null) => (d ? toLocalIso(d, timeZone) : null);
	const today = toLocalIso(now, timeZone).slice(0, 10);
	const firstDay = addDays(today, -PAST_DAYS);
	const lastDay = addDays(today, FUTURE_DAYS);

	const itemNames = {
		quoteLineItems: { select: { name: true } },
		quoteAddons: { select: { name: true } },
	};
	const client = { select: { id: true, name: true } };

	const [business, quoteRows, jobRows, clientRows, workerRows, serviceRows]: [
		{ name: string } | null, QuoteRow[], JobRow[], Named[], WorkerRow[], ServiceRow[]
	] = await Promise.all([
		prisma.business.findFirst({ select: { name: true } }),
		prisma.quote.findMany({
			where: { status: { in: ['draft', 'sent'] } },
			select: {
				id: true, status: true, createdAt: true, total: true,
				clientName: true, client, ...itemNames,
			},
			orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
			take: LIMITS.quotes + 1,
		}),
		prisma.job.findMany({
			where: {
				OR: [
					// A day wider on each side; trimmed to local calendar days below.
					{
						scheduledDate: {
							gte: new Date(now.getTime() - (PAST_DAYS + 2) * DAY_MS),
							lte: new Date(now.getTime() + (FUTURE_DAYS + 2) * DAY_MS),
						},
					},
					// Jobs converted from quotes start undated and still need scheduling.
					{ scheduledDate: null, status: { in: ['pending', 'in_progress'] } },
				],
			},
			select: {
				id: true, status: true, scheduledDate: true, address: true,
				clientName: true, client, quoteId: true, quote: { select: itemNames },
				assignments: {
					select: { workerId: true, scheduledDate: true },
					orderBy: { assignedAt: 'asc' },
				},
			},
			orderBy: [{ scheduledDate: 'asc' }, { id: 'asc' }],
		}),
		prisma.client.findMany({
			select: { id: true, name: true },
			orderBy: [{ name: 'asc' }, { id: 'asc' }],
			take: LIMITS.clients + 1,
		}),
		prisma.worker.findMany({
			where: { status: 'active' },
			select: {
				id: true, firstName: true, lastName: true, role: true,
				availability: {
					select: { dayOfWeek: true, startTime: true, endTime: true },
					orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
				},
			},
			orderBy: [{ firstName: 'asc' }, { id: 'asc' }],
			take: LIMITS.workers + 1,
		}),
		prisma.lineItem.findMany({
			where: { isActive: true },
			select: {
				id: true, name: true, description: true, basePrice: true, hasSizeMod: true,
				sizeSmall: true, sizeMedium: true, sizeLarge: true, isActive: true,
			},
			orderBy: [{ name: 'asc' }, { id: 'asc' }],
			take: LIMITS.services + 1,
		}),
	]);

	// Lists that were cut short, so that Ada does not read them as complete.
	const truncated: string[] = [];
	const cap = <T>(name: keyof typeof LIMITS, rows: T[]): T[] => {
		if (rows.length > LIMITS[name]) truncated.push(name);
		return rows.slice(0, LIMITS[name]);
	};

	const jobsInRange = cap('jobs', jobRows.filter(job => {
		const day = local(job.scheduledDate)?.slice(0, 10);
		return !day || (day >= firstDay && day <= lastDay);
	}));

	return {
		schemaVersion: SCHEMA_VERSION,
		generatedAt: toLocalIso(now, timeZone),
		timeZone,
		jobRange: { firstDay, lastDay },
		business: { name: business?.name ?? null },
		quotes: cap('quotes', quoteRows).map(q => ({
			id: q.id,
			status: q.status,
			createdAt: local(q.createdAt),
			total: q.total,
			serviceNames: serviceNames(q),
			client: q.client ?? { id: null, name: q.clientName },
		})),
		jobs: jobsInRange.map(j => ({
			id: j.id,
			status: j.status,
			scheduledStart: local(j.scheduledDate),
			quoteId: j.quoteId,
			serviceNames: j.quote ? serviceNames(j.quote) : [],
			client: j.client ?? { id: null, name: j.clientName },
			location: { city: cityFrom(j.address) },
			assignedWorkerIds: j.assignments.map(a => a.workerId),
		})),
		clients: cap('clients', clientRows),
		workers: cap('workers', workerRows).map(w => ({
			id: w.id,
			name: [w.firstName, w.lastName ? `${w.lastName[0]}.` : ''].join(' ').trim(),
			role: w.role,
			active: true,
			availability: w.availability.map(a => ({
				day: DAY_NAMES[a.dayOfWeek],
				startTime: a.startTime,
				endTime: a.endTime,
			})),
		})),
		services: cap('services', serviceRows).map(s => ({
			id: s.id,
			name: s.name,
			description: s.description?.slice(0, 500) ?? null,
			price: s.basePrice,
			...(s.hasSizeMod
				? { priceBySize: { small: s.sizeSmall, medium: s.sizeMedium, large: s.sizeLarge } }
				: {}),
			active: s.isActive,
		})),
		// One entry per worker on a listed job. A job with none is unassigned.
		dispatch: jobsInRange.flatMap(j =>
			j.assignments.map(a => ({
				jobId: j.id,
				workerId: a.workerId,
				scheduledStart: local(a.scheduledDate ?? j.scheduledDate),
			}))
		),
		truncated,
	};
}

function serviceNames(quote: QuoteItems): string[] {
	return [...quote.quoteLineItems, ...quote.quoteAddons].map(i => i.name);
}

/**
 * City from "123 Main St, Columbus, OH 43215". Addresses are free text, so
 * anything that does not clearly fit gives null rather than part of a street.
 */
function cityFrom(address: string): string | null {
	const parts = address.split(',').map(p => p.trim()).filter(Boolean);
	if (/^(usa?|united states)$/i.test(parts.at(-1) ?? '')) parts.pop();
	if (parts.length < 3 || !/^[a-z]{2}(\s+\d{5}(-\d{4})?)?$/i.test(parts.at(-1)!)) return null;
	const city = parts.at(-2)!;
	if (!/^[\p{L} .'-]+$/u.test(city)) return null;
	return /^(apt|apartment|suite|ste|unit|floor|fl|bldg|building|room|rm)\b/i.test(city) ? null : city;
}

function isTimeZone(value: string): boolean {
	if (!value) return false;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

/** ISO 8601 local time with offset, such as 2026-01-05T09:00:00-05:00. */
function toLocalIso(date: Date, timeZone: string): string {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat('en-US', {
			timeZone, hourCycle: 'h23', timeZoneName: 'longOffset',
			year: 'numeric', month: '2-digit', day: '2-digit',
			hour: '2-digit', minute: '2-digit', second: '2-digit',
		}).formatToParts(date).map(p => [p.type, p.value])
	);
	const offset = parts.timeZoneName.replace('GMT', '') || '+00:00';
	return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`;
}

function addDays(day: string, days: number): string {
	return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}
