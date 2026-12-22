import type { NextFunction, Request, Response } from 'express';
import type { UserProfile } from '@twiggy/shared';
import { AppError } from '../errors.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { getUserById } from '../services/authService.js';

declare global {
  namespace Express {
    interface Request {
      user?: UserProfile;
    }
  }
}

export async function resolveUserFromAuthHeader(authHeader: string | undefined): Promise<UserProfile> {
  if (!authHeader?.startsWith('Bearer ')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Missing Bearer token.');
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Empty Bearer token.');
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired Bearer token.');
  }

  const user = await getUserById(payload.sub);
  if (!user) {
    throw new AppError(401, 'USER_NOT_FOUND', 'Token user no longer exists.');
  }
  return user;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    req.user = await resolveUserFromAuthHeader(req.headers.authorization);
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (!req.headers.authorization) {
    next();
    return;
  }
  try {
    req.user = await resolveUserFromAuthHeader(req.headers.authorization);
  } catch {
    // Ignore invalid optional token on public browse endpoints.
  }
  next();
}
