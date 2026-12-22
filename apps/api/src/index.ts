import { createApp } from './app.js';
import { config } from './config.js';
import { pool } from './db/index.js';
import { startOrderSimulator, stopOrderSimulator } from './services/orderSimulator.js';

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`Twiggy API listening on http://localhost:${config.port}`);
  startOrderSimulator(config.orderSimIntervalMs);
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}, shutting down...`);
  stopOrderSimulator();
  server.close(() => {
    void pool.end().finally(() => process.exit(0));
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
