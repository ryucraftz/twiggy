export const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof DIETS)[number];

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_FLOW: readonly OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export const SPICE_LEVEL_MIN = 1;
export const SPICE_LEVEL_MAX = 5;

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000;
export const GST_RATE = 0.05;

export const ALLOWED_DISH_DIETS_FOR_USER: Record<Diet, readonly Diet[]> = {
  jain: ['jain'],
  veg: ['veg', 'jain'],
  eggetarian: ['veg', 'jain', 'eggetarian'],
  nonveg: ['veg', 'jain', 'eggetarian', 'nonveg'],
};
