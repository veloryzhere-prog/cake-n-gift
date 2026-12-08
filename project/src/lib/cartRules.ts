export const MAX_CART_QUANTITY = 100;

export function capCartQuantity(requestedQuantity: number, stock: number): number {
  if (!Number.isFinite(requestedQuantity) || !Number.isFinite(stock) || stock <= 0) {
    return 0;
  }

  return Math.max(
    0,
    Math.min(
      Math.floor(requestedQuantity),
      Math.floor(stock),
      MAX_CART_QUANTITY,
    ),
  );
}
