import './env.js';

const jwtSecret = process.env.JWT_SECRET ?? 'dev-twiggy-genie-secret-change-in-prod';
if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || jwtSecret.startsWith('dev-'))) {
  throw new Error('JWT_SECRET must be set to a strong secret in production.');
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  webOrigin: (process.env.WEB_ORIGIN ?? 'http://localhost:5173').trim().replace(/\/+$/, ''),
  orderSimIntervalMs: Number(process.env.ORDER_SIM_INTERVAL_MS ?? 10_000),
  geminiApiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
} as const;
