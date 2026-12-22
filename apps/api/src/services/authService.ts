import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type {
  AuthLoginInput,
  AuthRegisterInput,
  EvalTokenRequest,
  UserProfile,
} from '@twiggy/shared';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { AppError } from '../errors.js';
import { getCityCoords } from '../lib/geo.js';
import { signAccessToken } from '../lib/jwt.js';
import { hashPassword, verifyPassword } from '../lib/password.js';

function toUserProfile(row: typeof users.$inferSelect): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    address: row.address,
    city: row.city,
    lat: row.lat,
    lng: row.lng,
    diet: row.diet,
    allergens: row.allergens,
    budget: row.budget,
  };
}

export async function getUserById(userId: string): Promise<UserProfile | null> {
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const row = rows[0];
  return row ? toUserProfile(row) : null;
}

export async function registerUser(
  input: AuthRegisterInput,
): Promise<{ token: string; user: UserProfile }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existing.length > 0) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
  }

  const coords = getCityCoords(input.city);
  const inserted = await db
    .insert(users)
    .values({
      email: normalizedEmail,
      passwordHash: hashPassword(input.password),
      name: input.name,
      address: input.address,
      city: input.city,
      lat: coords.lat,
      lng: coords.lng,
      diet: input.diet,
      allergens: input.allergens.map((a) => a.toLowerCase()),
      budget: input.budget,
      isEval: false,
    })
    .returning();

  const row = inserted[0];
  if (!row) throw new AppError(500, 'CREATE_USER_FAILED', 'Failed to create user.');

  const token = signAccessToken({ sub: row.id, isEval: false });
  return { token, user: toUserProfile(row) };
}

export async function loginUser(
  input: AuthLoginInput,
): Promise<{ token: string; user: UserProfile }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  const row = rows[0];
  if (!row || !verifyPassword(input.password, row.passwordHash)) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const token = signAccessToken({ sub: row.id, isEval: row.isEval });
  return { token, user: toUserProfile(row) };
}

export async function updateUserProfile(
  userId: string,
  patch: Partial<Pick<UserProfile, 'name' | 'address' | 'city' | 'diet' | 'allergens' | 'budget'>>,
): Promise<UserProfile> {
  const updates: Partial<typeof users.$inferInsert> = {};
  if (patch.name !== undefined) updates.name = patch.name;
  if (patch.address !== undefined) updates.address = patch.address;
  if (patch.city !== undefined) {
    updates.city = patch.city;
    const coords = getCityCoords(patch.city);
    updates.lat = coords.lat;
    updates.lng = coords.lng;
  }
  if (patch.diet !== undefined) updates.diet = patch.diet;
  if (patch.allergens !== undefined) {
    updates.allergens = patch.allergens.map((a) => a.trim().toLowerCase()).filter(Boolean);
  }
  if (patch.budget !== undefined) updates.budget = patch.budget;

  const updated = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, userId))
    .returning();

  const row = updated[0];
  if (!row) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  return toUserProfile(row);
}

export async function createEvalUserToken(
  input: EvalTokenRequest,
): Promise<{ token: string; userId: string }> {
  const coords = getCityCoords(input.city);
  const id = randomUUID();
  const email = `eval-${id}@twiggy.local`;
  const address = input.address ?? `${input.city} Central, Eval Address`;

  const inserted = await db
    .insert(users)
    .values({
      id,
      email,
      passwordHash: hashPassword(randomUUID()),
      name: `Eval User (${input.diet})`,
      address,
      city: input.city,
      lat: coords.lat,
      lng: coords.lng,
      diet: input.diet,
      allergens: input.allergens.map((a) => a.toLowerCase()),
      budget: input.budget,
      isEval: true,
    })
    .returning({ id: users.id });

  const row = inserted[0];
  if (!row) throw new AppError(500, 'EVAL_USER_FAILED', 'Failed to create eval user.');

  const token = signAccessToken({ sub: row.id, isEval: true });
  return { token, userId: row.id };
}
