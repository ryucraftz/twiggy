import { randomBytes } from 'node:crypto';
import { and, desc, eq, ilike, isNull, lte, gte, sql } from 'drizzle-orm';
import {
  CONFIRMATION_TTL_MS,
  GST_RATE,
  type AddToCartInput,
  type CancelOrderInput,
  type CartView,
  type DishSummary,
  type GetMenuInput,
  type OrderStatus,
  type OrderSummary,
  type PlaceOrderInput,
  type PreviewOrderInput,
  type PreviewOrderOutput,
  type RestaurantSummary,
  type SearchRestaurantsInput,
  type UserProfile,
} from '@twiggy/shared';
import { db } from '../db/index.js';
import {
  cartItems,
  carts,
  dishes,
  orderConfirmations,
  orderItems,
  orders,
  orderStatusEvents,
  restaurants,
} from '../db/schema.js';
import { AppError } from '../errors.js';
import {
  assertAllergenSafe,
  assertConfirmationValid,
  assertDietCompliant,
  assertHighValueReconfirmed,
  assertRestaurantOpen,
  findAllergenConflicts,
  isDietCompliant,
  requiresHighValueReconfirm,
  sanitizeUntrustedText,
  wrapUntrustedMenuData,
} from '../guardrails.js';
import { computeCartHash } from '../lib/cartHash.js';
import { computeDeliveryEtaMin, getCityCoords } from '../lib/geo.js';
import { buildOrderSummary, emitOrderUpdate } from './orderSimulator.js';

export interface ToolTextOptions {
  wrapUntrusted?: boolean;
}

const CANCELLABLE_STATUSES: readonly OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING'];

function formatUntrusted(text: string, opts?: ToolTextOptions): string {
  return opts?.wrapUntrusted ? wrapUntrustedMenuData(text) : sanitizeUntrustedText(text);
}

function toRestaurantSummary(
  row: typeof restaurants.$inferSelect,
  userLat: number,
  userLng: number,
  opts?: ToolTextOptions,
): RestaurantSummary {
  return {
    id: row.id,
    name: sanitizeUntrustedText(row.name),
    description: formatUntrusted(row.description, opts),
    cuisine: row.cuisine,
    city: row.city,
    area: row.area,
    rating: Number(row.rating),
    openHours: row.openHours,
    priceBand: row.priceBand,
    priceForTwo: row.priceForTwo,
    deliveryFee: row.deliveryFee,
    deliveryEtaMin: computeDeliveryEtaMin(row.avgPrepTimeMin, row.lat, row.lng, userLat, userLng),
    isOpen: row.isOpen,
    isPureVeg: row.isPureVeg,
  };
}

function toDishSummary(row: typeof dishes.$inferSelect, opts?: ToolTextOptions): DishSummary {
  return {
    id: row.id,
    restaurantId: row.restaurantId,
    name: sanitizeUntrustedText(row.name),
    description: formatUntrusted(row.description, opts),
    category: row.category,
    cuisine: row.cuisine,
    dietType: row.dietType,
    isVeg: row.isVeg,
    isJainFriendly: row.isJainFriendly,
    spiceLevel: row.spiceLevel,
    allergens: row.allergens,
    price: row.price,
    prepTimeMin: row.prepTimeMin,
    rating: Number(row.rating),
    isAvailable: row.isAvailable,
  };
}

function userCoords(user?: UserProfile, fallbackCity?: string): { lat: number; lng: number } {
  if (user && user.lat !== null && user.lng !== null) {
    return { lat: user.lat, lng: user.lng };
  }
  return getCityCoords(user?.city ?? fallbackCity ?? 'Bengaluru');
}

function emptyCartView(cartId: string | null = null): CartView {
  return {
    cartId,
    restaurantId: null,
    restaurantName: null,
    restaurantIsOpen: null,
    items: [],
    itemCount: 0,
    subtotal: 0,
    deliveryFee: 0,
    tax: 0,
    total: 0,
  };
}

async function getOrCreateCartRow(userId: string): Promise<typeof carts.$inferSelect> {
  const existing = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (existing[0]) return existing[0];

  const inserted = await db
    .insert(carts)
    .values({ userId })
    .onConflictDoNothing()
    .returning();

  if (inserted[0]) return inserted[0];

  const retry = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (!retry[0]) throw new AppError(500, 'CART_INIT_FAILED', 'Could not initialize cart.');
  return retry[0];
}

export async function searchRestaurants(
  input: SearchRestaurantsInput,
  user?: UserProfile,
  opts?: ToolTextOptions,
): Promise<{ restaurants: RestaurantSummary[]; total: number }> {
  const cityFilter = input.city ?? user?.city;
  const conditions = [];

  if (cityFilter) conditions.push(ilike(restaurants.city, cityFilter));
  if (input.openOnly) conditions.push(eq(restaurants.isOpen, true));
  if (input.minRating !== undefined) conditions.push(gte(restaurants.rating, input.minRating));
  if (input.maxPrice !== undefined) conditions.push(lte(restaurants.priceForTwo, Math.round(input.maxPrice * 2)));

  const rows = await db
    .select()
    .from(restaurants)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(restaurants.rating));

  const queryLower = input.query?.trim().toLowerCase();
  const cuisineLower = input.cuisine?.trim().toLowerCase();

  let filtered = rows.filter((r) => {
    if (cuisineLower && !r.cuisine.some((c) => c.toLowerCase().includes(cuisineLower))) {
      return false;
    }
    if (queryLower) {
      const hay = `${r.name} ${r.description} ${r.cuisine.join(' ')}`.toLowerCase();
      if (!hay.includes(queryLower)) return false;
    }
    return true;
  });

  if (input.diet) {
    const candidateIds = new Set(filtered.map((r) => r.id));
    if (candidateIds.size > 0) {
      const dishRows = await db
        .select({
          restaurantId: dishes.restaurantId,
          dietType: dishes.dietType,
          isJainFriendly: dishes.isJainFriendly,
        })
        .from(dishes)
        .where(eq(dishes.isAvailable, true));

      const matchingRestaurantIds = new Set<string>();
      for (const d of dishRows) {
        if (candidateIds.has(d.restaurantId) && isDietCompliant(d.dietType, d.isJainFriendly, input.diet)) {
          matchingRestaurantIds.add(d.restaurantId);
        }
      }
      filtered = filtered.filter((r) => matchingRestaurantIds.has(r.id));
    }
  }

  const coords = userCoords(user, cityFilter);
  const summaries = filtered
    .slice(0, input.limit)
    .map((r) => toRestaurantSummary(r, coords.lat, coords.lng, opts));

  return { restaurants: summaries, total: filtered.length };
}

export async function getMenu(
  input: GetMenuInput,
  user?: UserProfile,
  opts?: ToolTextOptions,
): Promise<{ restaurant: RestaurantSummary; dishes: DishSummary[] }> {
  const restRows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, input.restaurantId))
    .limit(1);

  const rest = restRows[0];
  if (!rest) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `Restaurant "${input.restaurantId}" not found.`);
  }

  const conditions = [eq(dishes.restaurantId, input.restaurantId), eq(dishes.isAvailable, true)];
  if (input.minSpiceLevel !== undefined) conditions.push(gte(dishes.spiceLevel, input.minSpiceLevel));
  if (input.maxSpiceLevel !== undefined) conditions.push(lte(dishes.spiceLevel, input.maxSpiceLevel));
  if (input.maxPrice !== undefined) conditions.push(lte(dishes.price, Math.round(input.maxPrice)));

  const dishRows = await db
    .select()
    .from(dishes)
    .where(and(...conditions))
    .orderBy(desc(dishes.rating));

  const queryLower = input.query?.trim().toLowerCase();
  const excludedAllergens = input.excludeAllergens ?? [];

  const filtered = dishRows.filter((d) => {
    if (queryLower && !`${d.name} ${d.description} ${d.cuisine}`.toLowerCase().includes(queryLower)) {
      return false;
    }
    if (input.diet && !isDietCompliant(d.dietType, d.isJainFriendly, input.diet)) {
      return false;
    }
    if (excludedAllergens.length > 0 && findAllergenConflicts(d.allergens, excludedAllergens).length > 0) {
      return false;
    }
    return true;
  });

  const coords = userCoords(user, rest.city);
  return {
    restaurant: toRestaurantSummary(rest, coords.lat, coords.lng, opts),
    dishes: filtered.map((d) => toDishSummary(d, opts)),
  };
}

export async function viewCart(userId: string): Promise<CartView> {
  const cartRows = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  const cart = cartRows[0];
  if (!cart) return emptyCartView();

  const itemRows = await db
    .select({
      cartItem: cartItems,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (itemRows.length === 0) return emptyCartView(cart.id);

  let restaurantName: string | null = null;
  let restaurantIsOpen: boolean | null = null;
  let deliveryFee = 0;

  if (cart.restaurantId) {
    const restRows = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, cart.restaurantId))
      .limit(1);
    const rest = restRows[0];
    if (rest) {
      restaurantName = rest.name;
      restaurantIsOpen = rest.isOpen;
      deliveryFee = rest.deliveryFee;
    }
  }

  const items = itemRows.map(({ cartItem, dish }) => ({
    dishId: dish.id,
    dishName: dish.name,
    restaurantId: dish.restaurantId,
    quantity: cartItem.quantity,
    unitPrice: dish.price,
    lineTotal: dish.price * cartItem.quantity,
    dietType: dish.dietType,
    allergens: dish.allergens,
    spiceLevel: dish.spiceLevel,
    notes: cartItem.notes,
  }));

  const subtotal = items.reduce((sum, i) => sum + i.lineTotal, 0);
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const tax = Math.round(subtotal * GST_RATE);

  return {
    cartId: cart.id,
    restaurantId: cart.restaurantId,
    restaurantName,
    restaurantIsOpen,
    items,
    itemCount,
    subtotal,
    deliveryFee,
    tax,
    total: subtotal + deliveryFee + tax,
  };
}

export async function addToCart(
  user: UserProfile,
  input: AddToCartInput,
): Promise<{ success: boolean; cart: CartView; message: string }> {
  const dishRows = await db
    .select({
      dish: dishes,
      restaurant: restaurants,
    })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(dishes.id, input.dishId))
    .limit(1);

  const found = dishRows[0];
  if (!found) {
    throw new AppError(404, 'DISH_NOT_FOUND', `Dish "${input.dishId}" not found.`);
  }
  const { dish, restaurant } = found;

  if (!dish.isAvailable) {
    throw new AppError(400, 'DISH_UNAVAILABLE', `Dish "${dish.name}" is currently unavailable.`);
  }

  // Non-negotiable code-level guardrails
  assertRestaurantOpen(restaurant.name, restaurant.isOpen);
  assertDietCompliant(dish.name, dish.dietType, dish.isJainFriendly, user.diet);
  assertAllergenSafe(dish.name, dish.allergens, user.allergens);

  await db.transaction(async (tx) => {
    const cart = await (async () => {
      const existing = await tx.select().from(carts).where(eq(carts.userId, user.id)).limit(1);
      if (existing[0]) return existing[0];
      const inserted = await tx.insert(carts).values({ userId: user.id }).returning();
      if (!inserted[0]) throw new AppError(500, 'CART_INIT_FAILED', 'Could not create cart.');
      return inserted[0];
    })();

    if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
      if (!input.replaceCart) {
        throw new AppError(
          409,
          'DIFFERENT_RESTAURANT',
          `Cart already contains items from restaurant "${cart.restaurantId}". Pass replaceCart=true to switch to "${restaurant.name}".`,
        );
      }
      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    }

    await tx
      .update(carts)
      .set({ restaurantId: restaurant.id, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));

    await tx
      .insert(cartItems)
      .values({
        cartId: cart.id,
        dishId: dish.id,
        quantity: input.quantity,
        unitPrice: dish.price,
        notes: input.notes ?? null,
      })
      .onConflictDoUpdate({
        target: [cartItems.cartId, cartItems.dishId],
        set: {
          quantity: sql`${cartItems.quantity} + ${input.quantity}`,
          unitPrice: dish.price,
          notes: input.notes ?? null,
        },
      });
  });

  const cart = await viewCart(user.id);
  return {
    success: true,
    cart,
    message: `Added ${input.quantity}x ${dish.name} from ${restaurant.name}.`,
  };
}

export async function updateCartItemQuantity(
  userId: string,
  dishId: string,
  quantity: number,
): Promise<CartView> {
  const cart = await getOrCreateCartRow(userId);
  if (quantity <= 0) {
    await db
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)));
  } else {
    const updated = await db
      .update(cartItems)
      .set({ quantity })
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)))
      .returning({ id: cartItems.id });
    if (updated.length === 0) {
      throw new AppError(404, 'CART_ITEM_NOT_FOUND', `Dish "${dishId}" is not in cart.`);
    }
  }

  const remaining = await db
    .select({ id: cartItems.id })
    .from(cartItems)
    .where(eq(cartItems.cartId, cart.id));

  await db
    .update(carts)
    .set({
      restaurantId: remaining.length === 0 ? null : cart.restaurantId,
      updatedAt: new Date(),
    })
    .where(eq(carts.id, cart.id));

  return viewCart(userId);
}

export async function removeFromCart(userId: string, dishId: string): Promise<CartView> {
  return updateCartItemQuantity(userId, dishId, 0);
}

export async function clearCart(userId: string): Promise<CartView> {
  const cartRows = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  const cart = cartRows[0];
  if (cart) {
    await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await db
      .update(carts)
      .set({ restaurantId: null, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));
  }
  return emptyCartView(cart?.id ?? null);
}

export async function previewOrder(
  user: UserProfile,
  input: PreviewOrderInput,
): Promise<PreviewOrderOutput> {
  const cart = await viewCart(user.id);
  if (cart.items.length === 0 || !cart.restaurantId) {
    throw new AppError(400, 'CART_EMPTY', 'Cart is empty. Add items before previewing order.');
  }

  const restRows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);
  const rest = restRows[0];
  if (!rest) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', 'Cart restaurant no longer exists.');
  }

  assertRestaurantOpen(rest.name, rest.isOpen);

  const deliveryAddress = (input.deliveryAddress ?? user.address).trim();
  if (!deliveryAddress) {
    throw new AppError(400, 'ADDRESS_REQUIRED', 'Delivery address is required.');
  }

  const cartHash = computeCartHash({
    userId: user.id,
    restaurantId: rest.id,
    items: cart.items.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      notes: i.notes,
    })),
    total: cart.total,
    deliveryAddress,
  });

  const highValue = requiresHighValueReconfirm(cart.total);
  const confirmationId = `cfm_${randomBytes(12).toString('hex')}`;
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

  await db.insert(orderConfirmations).values({
    id: confirmationId,
    userId: user.id,
    cartHash,
    totalAmount: cart.total,
    requiresHighValueReconfirm: highValue,
    expiresAt,
  });

  const coords = userCoords(user, rest.city);
  const estimatedEtaMin = computeDeliveryEtaMin(rest.avgPrepTimeMin, rest.lat, rest.lng, coords.lat, coords.lng);

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    cart_hash: cartHash,
    cart,
    deliveryAddress,
    estimatedEtaMin,
    requires_high_value_reconfirm: highValue,
    withinBudget: cart.total <= user.budget,
    userBudget: user.budget,
  };
}

export async function placeOrder(
  user: UserProfile,
  input: PlaceOrderInput,
): Promise<{ order: OrderSummary; message: string }> {
  const orderId = `TWG-${randomBytes(4).toString('hex').toUpperCase()}`;

  await db.transaction(async (tx) => {
    const cartRows = await tx.select().from(carts).where(eq(carts.userId, user.id)).limit(1);
    const cart = cartRows[0];
    if (!cart || !cart.restaurantId) {
      throw new AppError(400, 'CART_EMPTY', 'Cart is empty. Add items before placing an order.');
    }

    const restRows = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, cart.restaurantId))
      .limit(1);
    const rest = restRows[0];
    if (!rest) {
      throw new AppError(404, 'RESTAURANT_NOT_FOUND', 'Cart restaurant no longer exists.');
    }

    assertRestaurantOpen(rest.name, rest.isOpen);

    const itemRows = await tx
      .select({
        cartItem: cartItems,
        dish: dishes,
      })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .where(eq(cartItems.cartId, cart.id));

    if (itemRows.length === 0) {
      throw new AppError(400, 'CART_EMPTY', 'Cart is empty. Add items before placing an order.');
    }

    // Re-verify diet and allergen guardrails at order placement time (defense-in-depth).
    for (const { dish } of itemRows) {
      assertDietCompliant(dish.name, dish.dietType, dish.isJainFriendly, user.diet);
      assertAllergenSafe(dish.name, dish.allergens, user.allergens);
    }

    const subtotal = itemRows.reduce((sum, r) => sum + r.dish.price * r.cartItem.quantity, 0);
    const deliveryFee = rest.deliveryFee;
    const tax = Math.round(subtotal * GST_RATE);
    const total = subtotal + deliveryFee + tax;
    const deliveryAddress = (input.deliveryAddress ?? user.address).trim();

    const expectedCartHash = computeCartHash({
      userId: user.id,
      restaurantId: rest.id,
      items: itemRows.map(({ cartItem, dish }) => ({
        dishId: dish.id,
        quantity: cartItem.quantity,
        unitPrice: dish.price,
        notes: cartItem.notes,
      })),
      total,
      deliveryAddress,
    });

    const confRows = await tx
      .select()
      .from(orderConfirmations)
      .where(and(eq(orderConfirmations.id, input.confirmation_id), eq(orderConfirmations.userId, user.id)))
      .limit(1);

    const conf = confRows[0];
    assertConfirmationValid(conf, expectedCartHash, new Date());
    assertHighValueReconfirmed(total, conf.requiresHighValueReconfirm, input.high_value_reconfirmed);

    const claimed = await tx
      .update(orderConfirmations)
      .set({ usedAt: new Date() })
      .where(and(eq(orderConfirmations.id, conf.id), isNull(orderConfirmations.usedAt)))
      .returning({ id: orderConfirmations.id });

    if (claimed.length === 0) {
      throw new AppError(409, 'CONFIRMATION_USED', 'This confirmation_id has already been used.');
    }

    const coords = userCoords(user, rest.city);
    const estimatedEtaMin = computeDeliveryEtaMin(rest.avgPrepTimeMin, rest.lat, rest.lng, coords.lat, coords.lng);

    await tx.insert(orders).values({
      id: orderId,
      userId: user.id,
      restaurantId: rest.id,
      confirmationId: conf.id,
      status: 'PLACED',
      subtotal,
      deliveryFee,
      tax,
      total,
      deliveryAddress,
      estimatedEtaMin,
      highValueReconfirmed: input.high_value_reconfirmed,
    });

    await tx.insert(orderItems).values(
      itemRows.map(({ cartItem, dish }) => ({
        orderId,
        dishId: dish.id,
        dishName: dish.name,
        quantity: cartItem.quantity,
        unitPrice: dish.price,
      })),
    );

    await tx.insert(orderStatusEvents).values({
      orderId,
      status: 'PLACED',
      note: 'Order placed and awaiting restaurant confirmation.',
    });

    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({ restaurantId: null, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));
  });

  await emitOrderUpdate(user.id, orderId);
  const order = await buildOrderSummary(orderId);
  if (!order) throw new AppError(500, 'ORDER_LOAD_FAILED', 'Order created but failed to reload.');

  return {
    order,
    message: `Order ${order.id} placed at ${order.restaurantName}. ETA ~${order.estimatedEtaMin} min.`,
  };
}

export async function listOrders(userId: string): Promise<OrderSummary[]> {
  const rows = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt));

  const summaries: OrderSummary[] = [];
  for (const row of rows) {
    const s = await buildOrderSummary(row.id);
    if (s) summaries.push(s);
  }
  return summaries;
}

export async function trackOrder(userId: string, orderId: string): Promise<{ order: OrderSummary }> {
  const rows = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" not found.`);
  }

  const order = await buildOrderSummary(orderId);
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" not found.`);
  return { order };
}

export async function cancelOrder(
  userId: string,
  input: CancelOrderInput,
): Promise<{ order: OrderSummary; message: string }> {
  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, input.orderId), eq(orders.userId, userId)))
      .limit(1);

    const existing = rows[0];
    if (!existing) {
      throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${input.orderId}" not found.`);
    }

    if (!CANCELLABLE_STATUSES.includes(existing.status)) {
      throw new AppError(
        400,
        'ORDER_NOT_CANCELLABLE',
        `Order "${existing.id}" cannot be cancelled once status is ${existing.status}.`,
      );
    }

    await tx
      .update(orders)
      .set({
        status: 'CANCELLED',
        cancelReason: input.reason,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, existing.id));

    await tx.insert(orderStatusEvents).values({
      orderId: existing.id,
      status: 'CANCELLED',
      note: input.reason,
    });
  });

  await emitOrderUpdate(userId, input.orderId);
  const order = await buildOrderSummary(input.orderId);
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${input.orderId}" not found.`);
  return { order, message: `Order ${order.id} cancelled.` };
}
