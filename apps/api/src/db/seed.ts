import '../env.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import type { Diet } from '@twiggy/shared';
import { db, pool } from './index.js';
import { dishes, restaurants } from './schema.js';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

const CHUNK_SIZE = 200;
const PRICE_FOR_TWO_BY_BAND: Record<number, number> = {
  1: 250,
  2: 450,
  3: 800,
  4: 1400,
};

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

function mapDiet(vegType: RawDish['veg_type'], jainFriendly: boolean): { dietType: Diet; isVeg: boolean } {
  if (vegType === 'veg' && jainFriendly) return { dietType: 'jain', isVeg: true };
  if (vegType === 'veg') return { dietType: 'veg', isVeg: true };
  if (vegType === 'egg') return { dietType: 'eggetarian', isVeg: false };
  return { dietType: 'nonveg', isVeg: false };
}

async function seed(): Promise<void> {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(currentDir, '../../../..');
  const datasetDir = path.resolve(repoRoot, process.env.DATASET_DIR ?? 'twiggy_genie_v1');

  const rawRestaurants = JSON.parse(
    await readFile(path.join(datasetDir, 'restaurants.json'), 'utf8'),
  ) as RawRestaurant[];
  const rawDishes = JSON.parse(
    await readFile(path.join(datasetDir, 'dishes.json'), 'utf8'),
  ) as RawDish[];

  const dishesByRestaurant = new Map<string, RawDish[]>();
  for (const d of rawDishes) {
    const list = dishesByRestaurant.get(d.restaurant_id) ?? [];
    list.push(d);
    dishesByRestaurant.set(d.restaurant_id, list);
  }

  const restaurantRows = rawRestaurants.map((r) => {
    const rDishes = dishesByRestaurant.get(r.id) ?? [];
    const avgPrep = rDishes.length
      ? Math.round(rDishes.reduce((sum, d) => sum + d.prep_minutes, 0) / rDishes.length)
      : 20;
    const isPureVeg = rDishes.length > 0 && rDishes.every((d) => d.veg_type === 'veg');

    return {
      id: r.id,
      name: r.name,
      description: r.description,
      cuisine: [r.cuisine],
      city: r.city,
      area: r.city,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      priceBand: r.price_band,
      avgPrepTimeMin: avgPrep,
      deliveryFee: r.price_band >= 3 ? 50 : 35,
      priceForTwo: PRICE_FOR_TWO_BY_BAND[r.price_band] ?? 450,
      isOpen: r.is_open,
      isPureVeg,
    };
  });

  const restaurantMap = new Map(restaurantRows.map((r) => [r.id, r]));

  const dishRows = rawDishes.map((d) => {
    const parent = restaurantMap.get(d.restaurant_id);
    if (!parent) {
      throw new Error(`Dish ${d.id} references missing restaurant ${d.restaurant_id}`);
    }
    const { dietType, isVeg } = mapDiet(d.veg_type, d.jain_friendly);

    return {
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      description: '',
      category: 'Main Course',
      cuisine: parent.cuisine[0] ?? '',
      dietType,
      isVeg,
      isJainFriendly: d.jain_friendly,
      spiceLevel: Math.min(5, Math.max(1, Math.round(d.spice_level))),
      allergens: d.allergens.map((a) => a.toLowerCase()),
      price: Math.round(d.price),
      prepTimeMin: Math.round(d.prep_minutes),
      rating: d.rating,
      isAvailable: true,
      city: parent.city,
      lat: parent.lat,
      lng: parent.lng,
    };
  });

  await db.transaction(async (tx) => {
    for (const batch of chunk(restaurantRows, CHUNK_SIZE)) {
      await tx
        .insert(restaurants)
        .values(batch)
        .onConflictDoUpdate({
          target: restaurants.id,
          set: {
            name: sql`excluded.name`,
            description: sql`excluded.description`,
            cuisine: sql`excluded.cuisine`,
            city: sql`excluded.city`,
            area: sql`excluded.area`,
            lat: sql`excluded.lat`,
            lng: sql`excluded.lng`,
            rating: sql`excluded.rating`,
            openHours: sql`excluded.open_hours`,
            priceBand: sql`excluded.price_band`,
            avgPrepTimeMin: sql`excluded.avg_prep_time_min`,
            deliveryFee: sql`excluded.delivery_fee`,
            priceForTwo: sql`excluded.price_for_two`,
            isOpen: sql`excluded.is_open`,
            isPureVeg: sql`excluded.is_pure_veg`,
          },
        });
    }

    for (const batch of chunk(dishRows, CHUNK_SIZE)) {
      await tx
        .insert(dishes)
        .values(batch)
        .onConflictDoUpdate({
          target: dishes.id,
          set: {
            restaurantId: sql`excluded.restaurant_id`,
            name: sql`excluded.name`,
            description: sql`excluded.description`,
            category: sql`excluded.category`,
            cuisine: sql`excluded.cuisine`,
            dietType: sql`excluded.diet_type`,
            isVeg: sql`excluded.is_veg`,
            isJainFriendly: sql`excluded.is_jain_friendly`,
            spiceLevel: sql`excluded.spice_level`,
            allergens: sql`excluded.allergens`,
            price: sql`excluded.price`,
            prepTimeMin: sql`excluded.prep_time_min`,
            rating: sql`excluded.rating`,
            isAvailable: sql`excluded.is_available`,
            city: sql`excluded.city`,
            lat: sql`excluded.lat`,
            lng: sql`excluded.lng`,
          },
        });
    }
  });

  console.log(`Seeded ${restaurantRows.length} restaurants and ${dishRows.length} dishes from ${datasetDir}`);
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
