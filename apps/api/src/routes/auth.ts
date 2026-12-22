import { Router, type Router as ExpressRouter } from 'express';
import {
  AllergenSchema,
  AuthLoginSchema,
  AuthRegisterSchema,
  DietSchema,
  EvalTokenRequestSchema,
} from '@twiggy/shared';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import {
  createEvalUserToken,
  loginUser,
  registerUser,
  updateUserProfile,
} from '../services/authService.js';

const ProfilePatchSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  address: z.string().min(1).max(300).optional(),
  city: z.string().min(1).max(100).optional(),
  diet: DietSchema.optional(),
  allergens: z.array(AllergenSchema).optional(),
  budget: z.number().int().positive().optional(),
});

export const authRouter: ExpressRouter = Router();

authRouter.post('/register', async (req, res, next) => {
  try {
    const input = AuthRegisterSchema.parse(req.body);
    const result = await registerUser(input);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const input = AuthLoginSchema.parse(req.body);
    const result = await loginUser(input);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

authRouter.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    const patch = ProfilePatchSchema.parse(req.body);
    const user = await updateUserProfile(req.user!.id, patch);
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

export const evalRouter: ExpressRouter = Router();

evalRouter.post('/token', async (req, res, next) => {
  try {
    const input = EvalTokenRequestSchema.parse(req.body);
    const result = await createEvalUserToken(input);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});
