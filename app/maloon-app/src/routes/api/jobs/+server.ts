import { prisma } from '$lib/prisma';
import { addDays, isDay, parseDateTime, startOfDay } from '$lib/server/business-time';
import { workerName } from '$lib/server/worker-fields';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { apiHandler } from '$lib/api-error';
import { geocodeAddress } from '$lib/geo';

export const GET: RequestHandler = apiHandler(async ({ url }) => {
	const dateParam = url.searchParams.get('date');
	const statusParam = url.searchParams.get('status');
	const skip = parseInt(url.searchParams.get('skip') ?? '0');
	const take = parseInt(url.searchParams.get('take') ?? '50');

	const where: any = {};

	if (dateParam) {
		if (!isDay(dateParam)) return json({ error: 'Invalid date' }, { status: 400 });
		where.scheduledDate = { gte: startOfDay(dateParam), lt: startOfDay(addDays(dateParam, 1)) };
	}

	if (url.searchParams.get('scheduled') === 'none') {
		where.scheduledDate = null;
	}

	if (statusParam) {
		where.status = statusParam;
	}

	const [jobs, total] = await Promise.all([
		prisma.job.findMany({
			where,
			include: {
				client: { select: { id: true, name: true } },
				quote: { select: { id: true, total: true, status: true } },
				assignments: { include: { worker: workerName } }
			},
			orderBy: { createdAt: 'desc' },
			skip,
			take,
		}),
		prisma.job.count({ where }),
	]);

	return json({ jobs, total });
});

export const POST: RequestHandler = apiHandler(async ({ request }) => {
	const data = await request.json();

	// For MVP: get or create business
	const business = await prisma.business.findFirst();
	let businessId = business?.id;
	if (!businessId) {
		const newBusiness = await prisma.business.create({
			data: { name: 'Indigo', slug: 'indigo' }
		});
		businessId = newBusiness.id;
	}

	let clientName = data.clientName;
	let address = data.address;

	if (data.clientId) {
		const client = await prisma.client.findUnique({ where: { id: data.clientId } });
		if (client) {
			clientName = client.name;
			address = data.address || client.address || '';
		}
	}

	// Geocode the address for the geofence check on photo uploads.
	// Soft-fail: if Nominatim is down/unavailable, the job is still created
	// with null lat/long; photo uploads will skip the geofence until coords exist.
	let latitude: number | null = null;
	let longitude: number | null = null;
	if (address && address.trim().length >= 3) {
		const coords = await geocodeAddress(address);
		if (coords) {
			latitude = coords.lat;
			longitude = coords.lon;
		}
	}

	const job = await prisma.job.create({
		data: {
			businessId,
			quoteId: data.quoteId ?? null,
			clientId: data.clientId ?? null,
			clientName,
			clientPhone: data.clientPhone,
			clientEmail: data.clientEmail,
			address,
			latitude,
			longitude,
			total: data.total ?? 0,
			scheduledDate: data.scheduledDate ? parseDateTime(data.scheduledDate) : null,
			status: data.status ?? 'pending',
			notes: data.notes,
			isRecurring: data.isRecurring ?? false,
			recurrencePattern: data.recurrencePattern,
			recurrenceEndDate: data.recurrenceEndDate ? new Date(data.recurrenceEndDate) : null,
		}
	});

	// If this was converted from a quote, update quote status
	if (data.quoteId) {
		await prisma.quote.update({
			where: { id: data.quoteId },
			data: { status: 'accepted' }
		});
	}

	return json(job, { status: 201 });
});
