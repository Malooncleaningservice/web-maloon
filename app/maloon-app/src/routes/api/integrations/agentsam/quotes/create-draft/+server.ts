import { WriteError, agentWrite, businessId, list, number, object, oneOf, text } from '$lib/server/agent-writes';
import { price, sizesOf } from '$lib/server/services';

type Item = { lineItemId?: string; name?: string; price?: number; size?: 'Small' | 'Medium' | 'Large'; quantity?: number };
type Line = { name: string; price: number; size: string | null; quantity: number };

const DEFAULT_RATE = 0.15; // as in the Quote model

export const POST = agentWrite({
	action: 'quote.createDraft',
	entityType: 'quote',
	fields: {
		clientId: text(191),
		clientName: text(191),
		address: text(191),
		squareFootage: number(0, 1000000),
		ratePerSqFt: number(0, 100),
		workerCount: number(1, 50, true),
		notes: text(2000),
		lineItems: list(object({
			lineItemId: text(191),
			name: text(180), // leaves room for " (Medium)"
			price,
			size: oneOf('Small', 'Medium', 'Large'),
			quantity: number(1, 100, true),
		}), 50),
		addons: list(object({ name: text(191), price }, ['name', 'price']), 20),
	},
	async apply(tx, input) {
		const client = input.clientId
			? await tx.client.findUnique({
				where: { id: input.clientId },
				select: { id: true, name: true, address: true, phone: true, email: true },
			})
			: null;
		if (input.clientId && !client) throw new WriteError(404, 'not_found', 'Client not found', 'clientId');
		const clientName = input.clientName ?? client?.name;
		if (!clientName) throw new WriteError(422, 'validation', 'clientName is required without clientId', 'clientName');

		const lineItems: Line[] = [];
		for (const [i, item] of ((input.lineItems ?? []) as Item[]).entries()) {
			lineItems.push(await toLine(tx, item, `lineItems[${i}]`));
		}
		const addons: { name: string; price: number }[] = input.addons ?? [];
		const squareFootage = input.squareFootage ?? 0;
		const ratePerSqFt = input.ratePerSqFt ?? DEFAULT_RATE;
		// `price` is the price of one. The total is always worked out here.
		const total = Math.round(100 * (
			squareFootage * ratePerSqFt +
			lineItems.reduce((sum, l) => sum + l.price * l.quantity, 0) +
			addons.reduce((sum, a) => sum + a.price, 0)
		)) / 100;
		const address = input.address ?? client?.address ?? null;
		const workerCount = input.workerCount ?? 1;

		const quote = await tx.quote.create({
			data: {
				businessId: await businessId(tx),
				clientId: client?.id ?? null,
				clientName,
				// For staff only: never returned to Ada or written to the change log.
				clientPhone: client?.phone ?? null,
				clientEmail: client?.email ?? null,
				address,
				squareFootage,
				ratePerSqFt,
				workerCount,
				status: 'draft',
				notes: input.notes ?? null,
				total,
				quoteLineItems: { create: lineItems },
				quoteAddons: { create: addons },
			},
			select: { id: true },
		});
		return {
			entityId: quote.id,
			before: null,
			after: {
				client: { id: client?.id ?? null, name: clientName },
				status: 'draft',
				total,
				squareFootage,
				ratePerSqFt,
				workerCount,
				lineItems,
				addons,
				...(address ? { address } : {}),
				...(input.notes ? { notes: input.notes } : {}),
			},
			warnings: total === 0 ? ['Quote total is $0'] : [],
		};
	},
});

/** Turns what Ada sent into a quote line, priced for one. */
async function toLine(tx: any, item: Item, field: string): Promise<Line> {
	const quantity = item.quantity ?? 1;
	const invalid = (name: string, message: string) => new WriteError(422, 'validation', message, `${field}.${name}`);
	const named = (name: string) => (item.size ? `${name} (${item.size})` : name);

	if (!item.lineItemId) {
		if (!item.name) throw invalid('name', 'name is required without lineItemId');
		if (item.price === undefined) throw invalid('price', 'price is required without lineItemId');
		return { name: named(item.name), price: item.price, size: item.size ?? null, quantity };
	}

	if (item.name) throw invalid('name', 'name comes from the price list when lineItemId is given');
	const service = await tx.lineItem.findUnique({ where: { id: item.lineItemId } });
	if (!service) throw new WriteError(404, 'not_found', 'Service not found', `${field}.lineItemId`);
	if (!service.isActive) throw invalid('lineItemId', 'This service is retired');

	const sizes = sizesOf(service);
	if (sizes && !item.size) throw invalid('size', 'This service needs a size: Small, Medium or Large');
	if (!sizes && item.size) throw invalid('size', 'This service has no sizes');
	const listPrice = sizes ? sizes[item.size!.toLowerCase() as keyof typeof sizes] : service.basePrice;
	const unitPrice = item.price ?? listPrice;
	if (unitPrice === null) throw invalid('size', 'The price list has no price for this size');
	return { name: named(service.name), price: unitPrice, size: item.size ?? null, quantity };
}
