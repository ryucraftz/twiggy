import { HIGH_VALUE_THRESHOLD_INR, ORDER_FLOW } from '@twiggy/shared';
import { Clock, Minus, Plus, ShieldAlert, ShoppingBag, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { CartView, OrderSummary } from '../types';

interface Props {
  cart: CartView | null;
  orders: OrderSummary[];
  onUpdateQty: (dishId: string, quantity: number) => void;
  onClearCart: () => void;
  onRequestPreview: () => void;
  onCancelOrder: (orderId: string) => void;
}

const STATUS_LABELS: Record<string, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const CANCELLABLE = new Set(['PLACED', 'ACCEPTED', 'PREPARING']);

export function CartOrderPanel({
  cart,
  orders,
  onUpdateQty,
  onClearCart,
  onRequestPreview,
  onCancelOrder,
}: Props) {
  const [tab, setTab] = useState<'cart' | 'orders'>('cart');

  const isHighValue = (cart?.total ?? 0) > HIGH_VALUE_THRESHOLD_INR;
  const activeOrdersCount = orders.filter(
    (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED',
  ).length;

  return (
    <aside className="flex w-[380px] shrink-0 flex-col border-l border-white/[0.08] bg-[#121215]">
      <div className="grid grid-cols-2 border-b border-white/[0.08] p-2">
        <button
          type="button"
          onClick={() => setTab('cart')}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 text-[12px] font-medium transition-colors duration-150 ease-out ${
            tab === 'cart' ? 'bg-[#18181C] text-[#F4F4F5]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
          }`}
        >
          <span>Cart</span>
          {cart && cart.itemCount > 0 ? (
            <span className="rounded bg-[#F59E0B]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#F59E0B]">
              {cart.itemCount}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 text-[12px] font-medium transition-colors duration-150 ease-out ${
            tab === 'orders' ? 'bg-[#18181C] text-[#F4F4F5]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
          }`}
        >
          <span>Orders</span>
          {activeOrdersCount > 0 ? (
            <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
          ) : null}
        </button>
      </div>

      {tab === 'cart' ? (
        <div className="flex flex-1 flex-col overflow-hidden">
          {!cart || cart.items.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
              <ShoppingBag className="h-5 w-5 text-[#A1A1AA]/50" />
              <p className="mt-3 text-[13px] text-[#A1A1AA]">Your cart is empty.</p>
              <p className="mt-1 text-[12px] text-[#A1A1AA]/60">
                Ask Genie to find dishes and add them here.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-[#F4F4F5]">
                    {cart.restaurantName ?? cart.restaurantId}
                  </p>
                  <p className="flex items-center gap-1.5 font-mono text-[10px] text-[#A1A1AA]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        cart.restaurantIsOpen ? 'bg-[#F59E0B]' : 'bg-[#A1A1AA]/40'
                      }`}
                    />
                    {cart.restaurantIsOpen ? 'Open' : 'Closed'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClearCart}
                  className="rounded-md p-1.5 text-[#A1A1AA] transition-colors duration-150 hover:bg-white/[0.05] hover:text-[#F4F4F5]"
                  aria-label="Clear cart"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
                {cart.items.map((item) => (
                  <div
                    key={item.dishId}
                    className="rounded-lg border border-white/[0.08] bg-[#0A0A0B] p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-[#F4F4F5]">
                          {item.dishName}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] uppercase text-[#A1A1AA]">
                          {item.dietType} · spice {item.spiceLevel}/5
                          {item.allergens.length > 0 ? ` · ${item.allergens.join(', ')}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-[12px] text-[#F4F4F5]">
                        ₹{item.lineTotal}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <span className="font-mono text-[11px] text-[#A1A1AA]">₹{item.unitPrice} ea</span>
                      <div className="flex items-center gap-2 rounded-md border border-white/[0.08] bg-[#121215] px-1 py-0.5">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.dishId, item.quantity - 1)}
                          className="p-1 text-[#A1A1AA] transition-colors hover:text-[#F4F4F5]"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-[16px] text-center font-mono text-[11px] text-[#F4F4F5]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.dishId, item.quantity + 1)}
                          className="p-1 text-[#A1A1AA] transition-colors hover:text-[#F4F4F5]"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                {isHighValue ? (
                  <div className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2 text-[11px] text-[#F59E0B]">
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Total exceeds ₹{HIGH_VALUE_THRESHOLD_INR.toLocaleString('en-IN')}. Explicit re-confirmation required before ordering.
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="border-t border-white/[0.08] px-5 py-4">
                <div className="space-y-1.5 font-mono text-[12px]">
                  <div className="flex justify-between text-[#A1A1AA]">
                    <span>Subtotal</span>
                    <span>₹{cart.subtotal}</span>
                  </div>
                  <div className="flex justify-between text-[#A1A1AA]">
                    <span>Delivery</span>
                    <span>₹{cart.deliveryFee}</span>
                  </div>
                  <div className="flex justify-between text-[#A1A1AA]">
                    <span>GST</span>
                    <span>₹{cart.tax}</span>
                  </div>
                  <div className="flex justify-between border-t border-white/[0.08] pt-2 text-[13px] font-medium text-[#F4F4F5]">
                    <span>Total</span>
                    <span>₹{cart.total}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onRequestPreview}
                  className="mt-4 w-full rounded-lg bg-[#F59E0B] py-2.5 text-[13px] font-medium text-[#0A0A0B] transition-opacity duration-150 ease-out hover:opacity-90"
                >
                  Preview Order in Chat
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {orders.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Clock className="h-5 w-5 text-[#A1A1AA]/50" />
              <p className="mt-3 text-[13px] text-[#A1A1AA]">No orders yet.</p>
            </div>
          ) : (
            orders.map((order) => {
              const flowIdx = ORDER_FLOW.indexOf(order.status);
              const cancelled = order.status === 'CANCELLED';

              return (
                <div
                  key={order.id}
                  className="rounded-xl border border-white/[0.08] bg-[#0A0A0B] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-[#A1A1AA]">{order.id}</span>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                        cancelled
                          ? 'border-white/[0.1] text-[#A1A1AA]'
                          : 'border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#F59E0B]'
                      }`}
                    >
                      {STATUS_LABELS[order.status] ?? order.status}
                    </span>
                  </div>

                  <p className="mt-1.5 text-[13px] font-medium text-[#F4F4F5]">
                    {order.restaurantName}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#A1A1AA]">
                    ₹{order.total} · ETA {order.estimatedEtaMin}m
                  </p>

                  {!cancelled ? (
                    <div className="mt-3 flex gap-1">
                      {ORDER_FLOW.map((step, i) => (
                        <div
                          key={step}
                          className={`h-1 flex-1 rounded-full transition-colors duration-200 ${
                            i <= flowIdx ? 'bg-[#F59E0B]' : 'bg-white/[0.08]'
                          }`}
                          title={STATUS_LABELS[step]}
                        />
                      ))}
                    </div>
                  ) : order.cancelReason ? (
                    <p className="mt-2 text-[11px] text-[#A1A1AA]">{order.cancelReason}</p>
                  ) : null}

                  <div className="mt-3 space-y-1 border-t border-white/[0.06] pt-2.5 text-[12px] text-[#A1A1AA]">
                    {order.items.map((it) => (
                      <div key={`${order.id}-${it.dishId}`} className="flex justify-between">
                        <span>
                          {it.quantity}× {it.dishName}
                        </span>
                        <span className="font-mono">₹{it.unitPrice * it.quantity}</span>
                      </div>
                    ))}
                  </div>

                  {CANCELLABLE.has(order.status) ? (
                    <button
                      type="button"
                      onClick={() => onCancelOrder(order.id)}
                      className="mt-3 w-full rounded-lg border border-white/[0.08] py-1.5 text-[11px] text-[#A1A1AA] transition-colors duration-150 hover:border-white/[0.2] hover:text-[#F4F4F5]"
                    >
                      Cancel Order
                    </button>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      )}
    </aside>
  );
}
