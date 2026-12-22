import { describe, expect, it } from 'vitest';
import {
  assertConfirmationValid,
  assertHighValueReconfirmed,
  requiresHighValueReconfirm,
} from '../src/guardrails.js';
import { computeCartHash } from '../src/lib/cartHash.js';
import { computeDeliveryEtaMin } from '../src/lib/geo.js';
import { getNextOrderStatus } from '../src/lib/orderStatus.js';

describe('order lifecycle & ETA', () => {
  it('advances strictly through PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED', () => {
    expect(getNextOrderStatus('PLACED')).toBe('ACCEPTED');
    expect(getNextOrderStatus('ACCEPTED')).toBe('PREPARING');
    expect(getNextOrderStatus('PREPARING')).toBe('OUT_FOR_DELIVERY');
    expect(getNextOrderStatus('OUT_FOR_DELIVERY')).toBe('DELIVERED');
    expect(getNextOrderStatus('DELIVERED')).toBeNull();
    expect(getNextOrderStatus('CANCELLED')).toBeNull();
  });

  it('computes ETA = prep + distance-based travel', () => {
    const near = computeDeliveryEtaMin(15, 12.9716, 77.5946, 12.972, 77.595);
    const far = computeDeliveryEtaMin(15, 12.9716, 77.5946, 13.06, 77.65);
    expect(near).toBeGreaterThanOrEqual(20);
    expect(far).toBeGreaterThan(near);
  });
});

describe('preview -> place confirmation flow', () => {
  it('enforces cart hash match and high-value reconfirmation together', () => {
    const items = [{ dishId: 'D0001', quantity: 10, unitPrice: 300 }];
    const total = 3185;
    const hash = computeCartHash({
      userId: 'u-eval',
      restaurantId: 'R001',
      items,
      total,
      deliveryAddress: 'Pune Office',
    });

    const confirmation = {
      id: 'cfm_hv',
      cartHash: hash,
      totalAmount: total,
      requiresHighValueReconfirm: requiresHighValueReconfirm(total),
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
    };

    expect(confirmation.requiresHighValueReconfirm).toBe(true);
    expect(() => assertConfirmationValid(confirmation, hash)).not.toThrow();
    expect(() => assertHighValueReconfirmed(total, confirmation.requiresHighValueReconfirm, false)).toThrow();
    expect(() => assertHighValueReconfirmed(total, confirmation.requiresHighValueReconfirm, true)).not.toThrow();
  });
});
