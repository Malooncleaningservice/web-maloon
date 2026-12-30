import { WriteError, agentWrite, boolean, checkNotStale, nullable, text } from '$lib/server/agent-writes';
import { price, priceBySize, sizeColumns, sizesOf } from '$lib/server/services';

const CHANGES = ['name', 'description', 'price', 'priceBySize', 'active'];

// There is no delete: `active: false` retires a service. Saved quotes keep
// their own copy of the name and price, so they do not change.
export const POST = agentWrite({
	action: 'service.update',
	entityType: 'service',
	fields: {
		serviceId: text(191),
		name: text(191),
		description: nullable(text(191)),
		price,
		priceBySize: nullable(priceBySize),
		active: boolean,
	},
	required: ['serviceId'],
	staleCheck: true,
	async apply(tx, input) {
		if (!CHANGES.some(name => input[name] !== undefined)) {
			throw new WriteError(422, 'validation', `Give at least one change: ${CHANGES.join(', ')}`);
		}
		await tx.$queryRaw`SELECT id FROM LineItem WHERE id = ${input.serviceId} FOR UPDATE`;
		const item = await tx.lineItem.findUnique({ where: { id: input.serviceId } });
		if (!item) throw new WriteError(404, 'not_found', 'Service not found', 'serviceId');
		checkNotStale(item.updatedAt, input);

		const current: Record<string, unknown> = {
			name: item.name,
			description: item.description,
			price: item.basePrice,
			priceBySize: sizesOf(item),
			active: item.isActive,
		};
		const changed = CHANGES.filter(name => input[name] !== undefined);
		const active = input.active ?? item.isActive;
		if (active && (input.name !== undefined || input.active !== undefined)) {
			const twin = await tx.lineItem.findFirst({
				where: { name: input.name ?? item.name, isActive: true, id: { not: item.id } },
				select: { id: true },
			});
			if (twin) throw new WriteError(409, 'duplicate', 'The price list already has a service with this name', 'name');
		}

		const updated = await tx.lineItem.update({
			where: { id: item.id },
			data: {
				name: input.name,
				description: input.description,
				basePrice: input.price,
				isActive: input.active,
				...(input.priceBySize !== undefined ? sizeColumns(input.priceBySize) : {}),
			},
			select: { updatedAt: true },
		});
		return {
			entityId: item.id,
			before: Object.fromEntries(changed.map(name => [name, current[name]])),
			after: Object.fromEntries(changed.map(name => [name, input[name]])),
			updatedAt: input.dryRun ? item.updatedAt : updated.updatedAt,
		};
	},
});
