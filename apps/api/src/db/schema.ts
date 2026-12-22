import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const dietEnum = pgEnum('diet', ['veg', 'jain', 'eggetarian', 'nonveg']);

export const orderStatusEnum = pgEnum('order_status', [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
]);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    name: text('name').notNull().default(''),
    address: text('address').notNull().default(''),
    city: text('city').notNull(),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    diet: dietEnum('diet').notNull().default('nonveg'),
    allergens: text('allergens').array().notNull().default([]),
    budget: integer('budget').notNull().default(1000),
    isEval: boolean('is_eval').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('users_city_idx').on(t.city)],
);

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    cuisine: text('cuisine').array().notNull().default([]),
    city: text('city').notNull(),
    area: text('area').notNull().default(''),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    rating: real('rating').notNull().default(4.0),
    openHours: text('open_hours').notNull().default('10:00-23:00'),
    priceBand: integer('price_band').notNull().default(2),
    avgPrepTimeMin: integer('avg_prep_time_min').notNull().default(20),
    deliveryFee: integer('delivery_fee').notNull().default(40),
    priceForTwo: integer('price_for_two').notNull().default(400),
    isOpen: boolean('is_open').notNull().default(true),
    isPureVeg: boolean('is_pure_veg').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('restaurants_city_idx').on(t.city),
    index('restaurants_open_idx').on(t.isOpen),
    index('restaurants_rating_idx').on(t.rating),
  ],
);

export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    category: text('category').notNull().default('Main Course'),
    cuisine: text('cuisine').notNull().default(''),
    dietType: dietEnum('diet_type').notNull(),
    isVeg: boolean('is_veg').notNull(),
    isJainFriendly: boolean('is_jain_friendly').notNull().default(false),
    spiceLevel: integer('spice_level').notNull().default(3),
    allergens: text('allergens').array().notNull().default([]),
    price: integer('price').notNull(),
    prepTimeMin: integer('prep_time_min').notNull().default(20),
    rating: real('rating').notNull().default(4.0),
    isAvailable: boolean('is_available').notNull().default(true),
    city: text('city').notNull(),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
  },
  (t) => [
    index('dishes_restaurant_idx').on(t.restaurantId),
    index('dishes_city_idx').on(t.city),
    index('dishes_diet_idx').on(t.dietType),
    index('dishes_price_idx').on(t.price),
    index('dishes_available_idx').on(t.isAvailable),
  ],
);

export const carts = pgTable('carts', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  restaurantId: text('restaurant_id').references(() => restaurants.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    unitPrice: integer('unit_price').notNull(),
    notes: text('notes'),
  },
  (t) => [uniqueIndex('cart_items_cart_dish_uidx').on(t.cartId, t.dishId)],
);

export const orderConfirmations = pgTable(
  'order_confirmations',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cartHash: text('cart_hash').notNull(),
    totalAmount: integer('total_amount').notNull(),
    requiresHighValueReconfirm: boolean('requires_high_value_reconfirm').notNull().default(false),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('order_confirmations_user_exp_idx').on(t.userId, t.expiresAt)],
);

export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    confirmationId: text('confirmation_id')
      .notNull()
      .unique()
      .references(() => orderConfirmations.id),
    status: orderStatusEnum('status').notNull().default('PLACED'),
    subtotal: integer('subtotal').notNull(),
    deliveryFee: integer('delivery_fee').notNull().default(0),
    tax: integer('tax').notNull().default(0),
    total: integer('total').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    estimatedEtaMin: integer('estimated_eta_min').notNull(),
    highValueReconfirmed: boolean('high_value_reconfirmed').notNull().default(false),
    cancelReason: text('cancel_reason'),
    placedAt: timestamp('placed_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('orders_user_placed_idx').on(t.userId, t.placedAt),
    index('orders_status_idx').on(t.status),
  ],
);

export const orderItems = pgTable('order_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: text('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  dishId: text('dish_id')
    .notNull()
    .references(() => dishes.id),
  dishName: text('dish_name').notNull(),
  quantity: integer('quantity').notNull(),
  unitPrice: integer('unit_price').notNull(),
});

export const orderStatusEvents = pgTable(
  'order_status_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: orderStatusEnum('status').notNull(),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('order_status_events_order_idx').on(t.orderId, t.createdAt)],
);
