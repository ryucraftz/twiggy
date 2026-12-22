import { EventEmitter } from 'node:events';
import { and, eq, inArray } from 'drizzle-orm';
import { type OrderStatus, type OrderSummary } from '@twiggy/shared';
import { db } from '../db/index.js';
import { orderItems, orders, orderStatusEvents, restaurants } from '../db/schema.js';
import { getNextOrderStatus } from '../lib/orderStatus.js';

export { getNextOrderStatus };

export interface OrderUpdateEvent {
  userId: string;
  order: OrderSummary;
}

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

const ACTIVE_STATUSES: OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'];

const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: 'Order placed and awaiting restaurant confirmation.',
  ACCEPTED: 'Restaurant accepted your order.',
  PREPARING: 'Kitchen is preparing your order.',
  OUT_FOR_DELIVERY: 'Delivery partner is on the way.',
  DELIVERED: 'Order delivered.',
  CANCELLED: 'Order cancelled.',
};

let simulatorTimer: NodeJS.Timeout | null = null;
let tickInFlight = false;

export async function buildOrderSummary(orderId: string): Promise<OrderSummary | null> {
  const orderRows = await db
    .select({
      order: orders,
      restaurantName: restaurants.name,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(eq(orders.id, orderId))
    .limit(1);

  const row = orderRows[0];
  if (!row) return null;

  const [items, events] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, orderId)),
    db.select().from(orderStatusEvents).where(eq(orderStatusEvents.orderId, orderId)),
  ]);

  events.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  return {
    id: row.order.id,
    restaurantId: row.order.restaurantId,
    restaurantName: row.restaurantName,
    status: row.order.status,
    subtotal: row.order.subtotal,
    deliveryFee: row.order.deliveryFee,
    tax: row.order.tax,
    total: row.order.total,
    deliveryAddress: row.order.deliveryAddress,
    estimatedEtaMin: row.order.estimatedEtaMin,
    highValueReconfirmed: row.order.highValueReconfirmed,
    cancelReason: row.order.cancelReason,
    placedAt: row.order.placedAt.toISOString(),
    updatedAt: row.order.updatedAt.toISOString(),
    items: items.map((i) => ({
      dishId: i.dishId,
      dishName: i.dishName,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
    timeline: events.map((e) => ({
      status: e.status,
      note: e.note,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}

export async function emitOrderUpdate(userId: string, orderId: string): Promise<void> {
  const summary = await buildOrderSummary(orderId);
  if (summary) {
    orderEvents.emit('update', { userId, order: summary } satisfies OrderUpdateEvent);
  }
}

export async function advanceActiveOrders(): Promise<number> {
  if (tickInFlight) return 0;
  tickInFlight = true;
  let advanced = 0;

  try {
    const active = await db
      .select({ id: orders.id, userId: orders.userId, status: orders.status })
      .from(orders)
      .where(inArray(orders.status, ACTIVE_STATUSES));

    for (const row of active) {
      const nextStatus = getNextOrderStatus(row.status);
      if (!nextStatus) continue;

      const updated = await db.transaction(async (tx) => {
        const res = await tx
          .update(orders)
          .set({ status: nextStatus, updatedAt: new Date() })
          .where(and(eq(orders.id, row.id), eq(orders.status, row.status)))
          .returning({ id: orders.id });

        if (res.length === 0) return false;

        await tx.insert(orderStatusEvents).values({
          orderId: row.id,
          status: nextStatus,
          note: STATUS_NOTES[nextStatus],
        });
        return true;
      });

      if (updated) {
        advanced += 1;
        await emitOrderUpdate(row.userId, row.id);
      }
    }
  } catch (err) {
    console.error('Order simulator tick failed:', err);
  } finally {
    tickInFlight = false;
  }

  return advanced;
}

export function startOrderSimulator(intervalMs: number): void {
  if (simulatorTimer) return;
  simulatorTimer = setInterval(() => {
    void advanceActiveOrders();
  }, intervalMs);
  simulatorTimer.unref();
}

export function stopOrderSimulator(): void {
  if (!simulatorTimer) return;
  clearInterval(simulatorTimer);
  simulatorTimer = null;
}
