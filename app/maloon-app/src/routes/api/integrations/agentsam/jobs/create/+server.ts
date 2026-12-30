import { prisma } from '$lib/prisma';
import { geocodeAddress } from '$lib/geo';
import { WriteError, agentWrite, businessId, dateTime, number, text } from '$lib/server/agent-writes';
import { toLocalIso } from '$lib/server/business-time';

export const POST = agentWrite({
	action: 'job.create',
	entityType: 'job',
	fields: {
		clientId: text(191),
		clientName: text(191),
		address: text(191),
		scheduledDate: dateTime,
		total: number(0, 100000),
		notes: text(2000),
	},
	async prepare(input, dryRun) {
		const client = input.clientId
			? await prisma.client.findUnique({
				where: { id: input.clientId },
				select: { id: true, name: true, address: true, phone: true, email: true },
			})
			: null;
		if (input.clientId && !client) throw new WriteError(404, 'not_found', 'Client not found', 'clientId');

		const clientName = input.clientName ?? client?.name;
		if (!clientName) throw new WriteError(422, 'validation', 'clientName is required without clientId', 'clientName');
		const address = input.address ?? client?.address?.trim();
		if (!address) throw new WriteError(422, 'validation', 'address is required, because this client has none saved', 'address');

		return { client, clientName, address, coords: dryRun ? null : await geocodeAddress(address) };
	},
	async apply(tx, input, { client, clientName, address, coords }) {
		const job = await tx.job.create({
			data: {
				businessId: await businessId(tx),
				clientId: client?.id ?? null,
				clientName,
				// For staff only: never returned to Ada or written to the change log.
				clientPhone: client?.phone ?? null,
				clientEmail: client?.email ?? null,
				address,
				latitude: coords?.lat ?? null,
				longitude: coords?.lon ?? null,
				total: input.total ?? 0,
				scheduledDate: input.scheduledDate ?? null,
				status: 'pending',
				notes: input.notes ?? null,
			},
			select: { id: true, updatedAt: true },
		});
		return {
			entityId: job.id,
			before: null,
			after: {
				client: { id: client?.id ?? null, name: clientName },
				address,
				status: 'pending',
				scheduledDate: input.scheduledDate ? toLocalIso(input.scheduledDate) : null,
				total: input.total ?? 0,
				...(input.notes ? { notes: input.notes } : {}),
			},
			warnings: [
				...(input.scheduledDate ? [] : ['Job has no date']),
				'Job has no workers assigned',
			],
			updatedAt: job.updatedAt,
		};
	},
});
