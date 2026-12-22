import cors from 'cors';
import express, { type Express } from 'express';
import { config } from './config.js';
import { errorHandler } from './errors.js';
import { mcpRouter } from './mcp/router.js';
import { agentRouter } from './routes/agent.js';
import { authRouter, evalRouter } from './routes/auth.js';
import { commerceRouter } from './routes/commerce.js';

export function createApp(): Express {
  const app = express();

  app.use(cors({ origin: config.webOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'twiggy-api' });
  });

  app.use('/mcp', mcpRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/eval', evalRouter);
  app.use('/api', agentRouter);
  app.use('/api', commerceRouter);

  app.use(errorHandler);
  return app;
}
