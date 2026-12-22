import { createHash } from 'node:crypto';

export interface CartHashInput {
  userId: string;
  restaurantId: string;
  items: Array<{
    dishId: string;
    quantity: number;
    unitPrice: number;
    notes?: string | null;
  }>;
  total: number;
  deliveryAddress: string;
}

export function computeCartHash(input: CartHashInput): string {
  const canonical = {
    userId: input.userId,
    restaurantId: input.restaurantId,
    items: [...input.items]
      .map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        notes: i.notes ?? '',
      }))
      .sort((a, b) => a.dishId.localeCompare(b.dishId)),
    total: input.total,
    deliveryAddress: input.deliveryAddress.trim(),
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
