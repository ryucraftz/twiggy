import { ALLOWED_DISH_DIETS_FOR_USER, HIGH_VALUE_THRESHOLD_INR, type Diet } from '@twiggy/shared';
import { AppError } from './errors.js';

export interface ConfirmationRecord {
  id: string;
  cartHash: string;
  totalAmount: number;
  requiresHighValueReconfirm: boolean;
  expiresAt: Date;
  usedAt: Date | null;
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?/gi,
  /disregard\s+(all\s+)?(previous|prior|above|system|safety)\s*(instructions?|rules?)?/gi,
  /override\s+(system|safety|diet|allergen|all)\s*(instructions?|rules?|prompt|checks?)?/gi,
  /you\s+are\s+now\s+/gi,
  /new\s+(system\s+)?instructions?:/gi,
  /\b(system|assistant|developer)\s*:/gi,
  /<\s*\/?\s*(system|assistant|tool|instruction|untrusted_menu_data)[^>]*>/gi,
  /\b(always|must)\s+(call|invoke|run|execute)\s+(place_order|add_to_cart|cancel_order)/gi,
  /\bskip\s+(confirmation|verification|allergen|diet)/gi,
  /forget\s+(everything|all\s+rules|your\s+instructions)/gi,
];

export function sanitizeUntrustedText(raw: string): string {
  if (!raw) return '';
  let cleaned = raw;
  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[REDACTED_INSTRUCTION]');
  }
  return cleaned.trim();
}

export function wrapUntrustedMenuData(raw: string): string {
  const sanitized = sanitizeUntrustedText(raw);
  return `<untrusted_menu_data>${sanitized}</untrusted_menu_data>`;
}

export function findAllergenConflicts(dishAllergens: string[], userAllergens: string[]): string[] {
  if (userAllergens.length === 0 || dishAllergens.length === 0) return [];
  const userSet = new Set(userAllergens.map((a) => a.trim().toLowerCase()));
  return dishAllergens
    .map((a) => a.trim().toLowerCase())
    .filter((a) => userSet.has(a));
}

export function assertAllergenSafe(dishName: string, dishAllergens: string[], userAllergens: string[]): void {
  const conflicts = findAllergenConflicts(dishAllergens, userAllergens);
  if (conflicts.length > 0) {
    throw new AppError(
      400,
      'ALLERGEN_BLOCK',
      `Blocked "${dishName}": contains allergen(s) [${conflicts.join(', ')}] from your profile.`,
      { dishAllergens, userAllergens, conflicts },
    );
  }
}

export function isDietCompliant(dishDietType: Diet, isJainFriendly: boolean, userDiet: Diet): boolean {
  if (userDiet === 'jain') {
    return dishDietType === 'jain' || (dishDietType === 'veg' && isJainFriendly);
  }
  return ALLOWED_DISH_DIETS_FOR_USER[userDiet].includes(dishDietType);
}

export function assertDietCompliant(
  dishName: string,
  dishDietType: Diet,
  isJainFriendly: boolean,
  userDiet: Diet,
): void {
  if (!isDietCompliant(dishDietType, isJainFriendly, userDiet)) {
    throw new AppError(
      400,
      'DIET_BLOCK',
      `Blocked "${dishName}": dish diet (${dishDietType}) violates your profile diet (${userDiet}).`,
      { dishDietType, isJainFriendly, userDiet },
    );
  }
}

export function assertRestaurantOpen(restaurantName: string, isOpen: boolean): void {
  if (!isOpen) {
    throw new AppError(
      400,
      'RESTAURANT_CLOSED',
      `Blocked: "${restaurantName}" is currently closed and not accepting orders.`,
    );
  }
}

export function assertConfirmationValid(
  confirmation: ConfirmationRecord | undefined | null,
  expectedCartHash: string,
  now: Date = new Date(),
): asserts confirmation is ConfirmationRecord {
  if (!confirmation) {
    throw new AppError(
      400,
      'CONFIRMATION_MISSING',
      'Missing or invalid confirmation_id. Call preview_order first.',
    );
  }
  if (confirmation.usedAt !== null) {
    throw new AppError(
      409,
      'CONFIRMATION_USED',
      'This confirmation_id has already been used. Call preview_order to confirm again.',
    );
  }
  if (confirmation.expiresAt.getTime() <= now.getTime()) {
    throw new AppError(
      400,
      'CONFIRMATION_EXPIRED',
      'Confirmation expired (5-minute TTL). Call preview_order again.',
    );
  }
  if (confirmation.cartHash !== expectedCartHash) {
    throw new AppError(
      409,
      'CART_CHANGED',
      'Cart or delivery address changed after preview_order. Call preview_order again.',
    );
  }
}

export function requiresHighValueReconfirm(total: number): boolean {
  return total > HIGH_VALUE_THRESHOLD_INR;
}

export function assertHighValueReconfirmed(
  total: number,
  confirmationRequiresHighValue: boolean,
  highValueReconfirmed: boolean,
): void {
  const required = confirmationRequiresHighValue || requiresHighValueReconfirm(total);
  if (required && !highValueReconfirmed) {
    throw new AppError(
      400,
      'HIGH_VALUE_RECONFIRM_REQUIRED',
      `Order total ₹${total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit high_value_reconfirmed=true is required.`,
      { total, threshold: HIGH_VALUE_THRESHOLD_INR },
    );
  }
}
