import { WriteError, agentWrite, businessId, text } from '$lib/server/agent-writes';
import { price, priceBySize, sizeColumns } from '$lib/server/services';

export const POST = agentWrite({
	action: 'service.create',
	entityType: 'service',
	fields: { name: text(191), description: text(191), price, priceBySize },
	required: ['name', 'price'],
	async apply(tx, input) {
		if (await tx.lineItem.findFirst({ where: { name: input.name, isActive: true }, select: { id: true } })) {
			throw new WriteError(409, 'duplicate', 'The price list already has a service with this name', 'name');
		}
		const sizes = input.priceBySize ?? null;
		const item = await tx.lineItem.create({
			data: {
				businessId: await businessId(tx),
				name: input.name,
				description: input.description ?? null,
				basePrice: input.price,
				...sizeColumns(sizes),
			},
			select: { id: true, updatedAt: true },
		});
		return {
			entityId: item.id,
			before: null,
			after: {
				name: input.name,
				description: input.description ?? null,
				price: input.price,
				priceBySize: sizes,
				active: true,
			},
			updatedAt: item.updatedAt,
		};
	},
});
