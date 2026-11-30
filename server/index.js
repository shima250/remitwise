import os from 'node:os';
import dotenv from 'dotenv';
import { createApp } from './app.js';
import { createRatesService } from './services/rates.js';

dotenv.config({ quiet: true });

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const SERVER_NAME = process.env.SERVER_NAME || os.hostname();
// Number of proxies in front of Node: 1 locally behind nothing/one proxy, 2 on Web01/Web02 (HAProxy -> Nginx -> Node).
const TRUST_PROXY = process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : 'loopback';

const apiKey = process.env.EXCHANGE_RATE_API_KEY?.trim();
if (!apiKey) {
  console.warn('[startup] EXCHANGE_RATE_API_KEY is not set. Running on the free fallback API only. See README → "API keys".');
}

const ratesService = createRatesService({ apiKey });
const app = createApp({
  ratesService,
  serverName: SERVER_NAME,
  trustProxy: TRUST_PROXY,
  rateLimitPerMinute: Number(process.env.RATE_LIMIT_PER_MINUTE) || 120,
});

const server = app.listen(PORT, HOST, () => {
  console.log(`[startup] RemitWise running on http://${HOST}:${PORT} (server: ${SERVER_NAME})`);
});

const shutdown = (signal) => {
  console.log(`[shutdown] ${signal} received, closing server`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
