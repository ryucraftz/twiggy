import { describe, expect, it } from 'vitest';
import { computeCartHash } from '../src/lib/cartHash.js';

describe('computeCartHash', () => {
  const base = {
    userId: 'u1',
    restaurantId: 'R001',
    items: [
      { dishId: 'D0001', quantity: 1, unitPrice: 300, notes: null },
      { dishId: 'D0005', quantity: 2, unitPrice: 200, notes: 'mild' },
    ],
    total: 735,
    deliveryAddress: '12 MG Road, Bengaluru',
  };

  it('is stable regardless of item ordering', () => {
    const h1 = computeCartHash(base);
    const h2 = computeCartHash({ ...base, items: [...base.items].reverse() });
    expect(h1).toBe(h2);
  });

  it('changes on quantity, price, dish, or address mutation', () => {
    const orig = computeCartHash(base);
    expect(
      computeCartHash({
        ...base,
        items: [{ dishId: 'D0001', quantity: 2, unitPrice: 300 }, base.items[1]!],
      }),
    ).not.toBe(orig);
    expect(computeCartHash({ ...base, total: 900 })).not.toBe(orig);
    expect(computeCartHash({ ...base, deliveryAddress: 'Other Address' })).not.toBe(orig);
  });
});
