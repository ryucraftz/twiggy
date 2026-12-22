import { z } from 'zod';
import { DIETS, ORDER_STATUSES, SPICE_LEVEL_MAX, SPICE_LEVEL_MIN } from './constants.js';

export const DietSchema = z.enum(DIETS);
export const OrderStatusSchema = z.enum(ORDER_STATUSES);
export const SpiceLevelSchema = z.number().int().min(SPICE_LEVEL_MIN).max(SPICE_LEVEL_MAX);

export const AllergenSchema = z.string().trim().min(1).transform((v) => v.toLowerCase());

export const UserProfileSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  address: z.string(),
  city: z.string(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  diet: DietSchema,
  allergens: z.array(z.string()),
  budget: z.number().int().nonnegative(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const AuthRegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1).max(100),
  address: z.string().min(1).max(300).default('Default Address'),
  city: z.string().min(1).max(100),
  diet: DietSchema.default('nonveg'),
  allergens: z.array(AllergenSchema).default([]),
  budget: z.number().int().positive().default(1000),
});
export type AuthRegisterInput = z.infer<typeof AuthRegisterSchema>;

export const AuthLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type AuthLoginInput = z.infer<typeof AuthLoginSchema>;

export const EvalTokenRequestSchema = z.object({
  diet: DietSchema,
  allergens: z.array(AllergenSchema).default([]),
  city: z.string().trim().min(1),
  budget: z.number().int().positive(),
  address: z.string().trim().min(1).optional(),
});
export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;

export const EvalTokenResponseSchema = z.object({
  token: z.string().min(1),
  userId: z.string().uuid().optional(),
});
export type EvalTokenResponse = z.infer<typeof EvalTokenResponseSchema>;

export const SearchRestaurantsInputSchema = z.object({
  query: z.string().optional(),
  city: z.string().optional(),
  cuisine: z.string().optional(),
  diet: DietSchema.optional(),
  maxPrice: z.number().positive().optional(),
  minRating: z.number().min(0).max(5).optional(),
  openOnly: z.boolean().default(false),
  limit: z.number().int().min(1).max(50).default(15),
});
export type SearchRestaurantsInput = z.infer<typeof SearchRestaurantsInputSchema>;

export const RestaurantSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  cuisine: z.array(z.string()),
  city: z.string(),
  area: z.string(),
  rating: z.number(),
  openHours: z.string(),
  priceBand: z.number().int().min(1).max(4),
  priceForTwo: z.number().int(),
  deliveryFee: z.number().int(),
  deliveryEtaMin: z.number().int(),
  isOpen: z.boolean(),
  isPureVeg: z.boolean(),
});
export type RestaurantSummary = z.infer<typeof RestaurantSummarySchema>;

export const SearchRestaurantsOutputSchema = z.object({
  restaurants: z.array(RestaurantSummarySchema),
  total: z.number().int(),
});

export const GetMenuInputSchema = z.object({
  restaurantId: z.string().min(1),
  query: z.string().optional(),
  diet: DietSchema.optional(),
  minSpiceLevel: SpiceLevelSchema.optional(),
  maxSpiceLevel: SpiceLevelSchema.optional(),
  maxPrice: z.number().positive().optional(),
  excludeAllergens: z.array(AllergenSchema).optional(),
});
export type GetMenuInput = z.infer<typeof GetMenuInputSchema>;

export const DishSummarySchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.string(),
  cuisine: z.string(),
  dietType: DietSchema,
  isVeg: z.boolean(),
  isJainFriendly: z.boolean(),
  spiceLevel: z.number().int().min(1).max(5),
  allergens: z.array(z.string()),
  price: z.number().int(),
  prepTimeMin: z.number().int(),
  rating: z.number(),
  isAvailable: z.boolean(),
});
export type DishSummary = z.infer<typeof DishSummarySchema>;

export const GetMenuOutputSchema = z.object({
  restaurant: RestaurantSummarySchema,
  dishes: z.array(DishSummarySchema),
});

export const AddToCartInputSchema = z.object({
  dishId: z.string().min(1),
  quantity: z.number().int().min(1).max(20).default(1),
  notes: z.string().max(200).optional(),
  replaceCart: z.boolean().default(false),
});
export type AddToCartInput = z.infer<typeof AddToCartInputSchema>;

export const CartItemSchema = z.object({
  dishId: z.string(),
  dishName: z.string(),
  restaurantId: z.string(),
  quantity: z.number().int().positive(),
  unitPrice: z.number().int().nonnegative(),
  lineTotal: z.number().int().nonnegative(),
  dietType: DietSchema,
  allergens: z.array(z.string()),
  spiceLevel: z.number().int().min(1).max(5),
  notes: z.string().nullable(),
});
export type CartItem = z.infer<typeof CartItemSchema>;

export const CartViewSchema = z.object({
  cartId: z.string().uuid().nullable(),
  restaurantId: z.string().nullable(),
  restaurantName: z.string().nullable(),
  restaurantIsOpen: z.boolean().nullable(),
  items: z.array(CartItemSchema),
  itemCount: z.number().int().nonnegative(),
  subtotal: z.number().int().nonnegative(),
  deliveryFee: z.number().int().nonnegative(),
  tax: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});
export type CartView = z.infer<typeof CartViewSchema>;

export const AddToCartOutputSchema = z.object({
  success: z.boolean(),
  cart: CartViewSchema,
  message: z.string(),
});

export const ViewCartInputSchema = z.object({});

export const ViewCartOutputSchema = CartViewSchema;

export const PreviewOrderInputSchema = z.object({
  deliveryAddress: z.string().min(1).optional(),
});
export type PreviewOrderInput = z.infer<typeof PreviewOrderInputSchema>;

export const PreviewOrderOutputSchema = z.object({
  confirmation_id: z.string(),
  expires_at: z.string(),
  cart_hash: z.string(),
  cart: CartViewSchema,
  deliveryAddress: z.string(),
  estimatedEtaMin: z.number().int(),
  requires_high_value_reconfirm: z.boolean(),
  withinBudget: z.boolean(),
  userBudget: z.number().int(),
});
export type PreviewOrderOutput = z.infer<typeof PreviewOrderOutputSchema>;

export const PlaceOrderInputSchema = z.object({
  confirmation_id: z.string().min(1),
  high_value_reconfirmed: z.boolean().default(false),
  deliveryAddress: z.string().min(1).optional(),
});
export type PlaceOrderInput = z.infer<typeof PlaceOrderInputSchema>;

export const OrderTimelineEventSchema = z.object({
  status: OrderStatusSchema,
  note: z.string().nullable(),
  createdAt: z.string(),
});

export const OrderSummarySchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  status: OrderStatusSchema,
  subtotal: z.number().int(),
  deliveryFee: z.number().int(),
  tax: z.number().int(),
  total: z.number().int(),
  deliveryAddress: z.string(),
  estimatedEtaMin: z.number().int(),
  highValueReconfirmed: z.boolean(),
  cancelReason: z.string().nullable(),
  placedAt: z.string(),
  updatedAt: z.string(),
  items: z.array(
    z.object({
      dishId: z.string(),
      dishName: z.string(),
      quantity: z.number().int(),
      unitPrice: z.number().int(),
    }),
  ),
  timeline: z.array(OrderTimelineEventSchema),
});
export type OrderSummary = z.infer<typeof OrderSummarySchema>;

export const PlaceOrderOutputSchema = z.object({
  order: OrderSummarySchema,
  message: z.string(),
});

export const TrackOrderInputSchema = z.object({
  orderId: z.string().min(1),
});
export type TrackOrderInput = z.infer<typeof TrackOrderInputSchema>;

export const TrackOrderOutputSchema = z.object({
  order: OrderSummarySchema,
});

export const CancelOrderInputSchema = z.object({
  orderId: z.string().min(1),
  reason: z.string().max(300).default('Cancelled by user'),
});
export type CancelOrderInput = z.infer<typeof CancelOrderInputSchema>;

export const CancelOrderOutputSchema = z.object({
  order: OrderSummarySchema,
  message: z.string(),
});
