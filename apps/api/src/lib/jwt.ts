import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export interface TokenPayload {
  sub: string;
  isEval: boolean;
}

export function signAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): TokenPayload {
  const decoded = jwt.verify(token, config.jwtSecret);
  if (typeof decoded !== 'object' || !decoded || typeof decoded.sub !== 'string') {
    throw new Error('Invalid token payload');
  }
  return {
    sub: decoded.sub,
    isEval: Boolean((decoded as Record<string, unknown>).isEval),
  };
}
