import { prisma } from '$lib/prisma';
import { workerName } from '$lib/server/worker-fields';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { apiHandler } from '$lib/api-error';

export const GET: RequestHandler = apiHandler(async ({ params }) => {
	const client = await prisma.client.findUnique({
		where: { id: params.id },
		include: {
			quotes: {
				orderBy: { createdAt: 'desc' },
				include: { quoteLineItems: true, quoteAddons: true }
			},
			jobs: {
				orderBy: { createdAt: 'desc' },
				include: {
					assignments: { include: { worker: workerName } },
					_count: { select: { sections: true } }
				}
			}
		}
	});
	if (!client) return json({ error: 'Not found' }, { status: 404 });
	return json(client);
});

export const PATCH: RequestHandler = apiHandler(async ({ params, request }) => {
	const data = await request.json();
	const client = await prisma.client.update({
		where: { id: params.id },
		data: {
			name: data.name,
			phone: data.phone,
			email: data.email,
			address: data.address,
			notes: data.notes,
		}
	});
	return json(client);
});

export const DELETE: RequestHandler = apiHandler(async ({ params }) => {
	await prisma.client.delete({ where: { id: params.id } });
	return json({ success: true });
});
