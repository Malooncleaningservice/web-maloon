import { number, object } from '$lib/server/agent-writes';

// The price list (LineItem), as Ada sees it: one price, or one for each size.

export const price = number(0, 100000);
export const priceBySize = object({ small: price, medium: price, large: price }, ['small', 'medium', 'large']);

type Sizes = { small: number; medium: number; large: number };

export const sizeColumns = (sizes: Sizes | null) => ({
	hasSizeMod: !!sizes,
	sizeSmall: sizes?.small ?? null,
	sizeMedium: sizes?.medium ?? null,
	sizeLarge: sizes?.large ?? null,
});

export const sizesOf = (item: {
	hasSizeMod: boolean; sizeSmall: number | null; sizeMedium: number | null; sizeLarge: number | null;
}) => (item.hasSizeMod ? { small: item.sizeSmall, medium: item.sizeMedium, large: item.sizeLarge } : null);
