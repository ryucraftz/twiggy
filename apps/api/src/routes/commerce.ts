import { Router, type Router as ExpressRouter } from 'express';
import {
  AddToCartInputSchema,
  CancelOrderInputSchema,
  GetMenuInputSchema,
  PlaceOrderInputSchema,
  PreviewOrderInputSchema,
  SearchRestaurantsInputSchema,
} from '@twiggy/shared';
import { z } from 'zod';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  listOrders,
  placeOrder,
  previewOrder,
  removeFromCart,
  searchRestaurants,
  trackOrder,
  updateCartItemQuantity,
  viewCart,
} from '../services/commerceService.js';

const UpdateQtySchema = z.object({
  quantity: z.number().int().min(0).max(20),
});

export const commerceRouter: ExpressRouter = Router();

commerceRouter.get('/restaurants', optionalAuth, async (req, res, next) => {
  try {
    const q = req.query;
    const input = SearchRestaurantsInputSchema.parse({
      query: typeof q.query === 'string' ? q.query : undefined,
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      diet: typeof q.diet === 'string' ? q.diet : undefined,
      maxPrice: q.maxPrice !== undefined ? Number(q.maxPrice) : undefined,
      minRating: q.minRating !== undefined ? Number(q.minRating) : undefined,
      openOnly: q.openOnly === 'true',
      limit: q.limit !== undefined ? Number(q.limit) : undefined,
    });
    const result = await searchRestaurants(input, req.user, { wrapUntrusted: false });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/restaurants/:id/menu', optionalAuth, async (req, res, next) => {
  try {
    const q = req.query;
    const input = GetMenuInputSchema.parse({
      restaurantId: String(req.params.id),
      query: typeof q.query === 'string' ? q.query : undefined,
      diet: typeof q.diet === 'string' ? q.diet : undefined,
      minSpiceLevel: q.minSpiceLevel !== undefined ? Number(q.minSpiceLevel) : undefined,
      maxSpiceLevel: q.maxSpiceLevel !== undefined ? Number(q.maxSpiceLevel) : undefined,
      maxPrice: q.maxPrice !== undefined ? Number(q.maxPrice) : undefined,
      excludeAllergens:
        typeof q.excludeAllergens === 'string' && q.excludeAllergens.trim()
          ? q.excludeAllergens.split(',').map((a) => a.trim())
          : undefined,
    });
    const result = await getMenu(input, req.user, { wrapUntrusted: false });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/cart', requireAuth, async (req, res, next) => {
  try {
    const cart = await viewCart(req.user!.id);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/cart/items', requireAuth, async (req, res, next) => {
  try {
    const input = AddToCartInputSchema.parse(req.body);
    const result = await addToCart(req.user!, input);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.patch('/cart/items/:dishId', requireAuth, async (req, res, next) => {
  try {
    const { quantity } = UpdateQtySchema.parse(req.body);
    const cart = await updateCartItemQuantity(req.user!.id, String(req.params.dishId), quantity);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete('/cart/items/:dishId', requireAuth, async (req, res, next) => {
  try {
    const cart = await removeFromCart(req.user!.id, String(req.params.dishId));
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete('/cart', requireAuth, async (req, res, next) => {
  try {
    const cart = await clearCart(req.user!.id);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/preview', requireAuth, async (req, res, next) => {
  try {
    const input = PreviewOrderInputSchema.parse(req.body ?? {});
    const preview = await previewOrder(req.user!, input);
    res.json(preview);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders', requireAuth, async (req, res, next) => {
  try {
    const input = PlaceOrderInputSchema.parse(req.body);
    const result = await placeOrder(req.user!, input);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/orders', requireAuth, async (req, res, next) => {
  try {
    const orders = await listOrders(req.user!.id);
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/orders/:id', requireAuth, async (req, res, next) => {
  try {
    const result = await trackOrder(req.user!.id, String(req.params.id));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const input = CancelOrderInputSchema.parse({
      orderId: String(req.params.id),
      reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
    });
    const result = await cancelOrder(req.user!.id, input);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
