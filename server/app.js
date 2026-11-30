import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import { AppError } from './lib/errors.js';
import { parseAmount, parseCurrency, parseDays } from './lib/validate.js';
import { REGION_NAMES } from './data/regions.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

export function createApp({ ratesService, serverName = os.hostname(), trustProxy = 'loopback', rateLimitPerMinute = 120, logger = console }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);

  // Lets you see which web server answered each request when testing the load balancer.
  app.use((req, res, next) => {
    res.set('X-Served-By', serverName);
    next();
  });

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: null, // the school servers serve plain HTTP
        },
      },
      strictTransportSecurity: false,
    }),
  );
  app.use(compression());

  const api = express.Router();
  api.use(
    rateLimit({
      windowMs: 60 * 1000,
      limit: rateLimitPerMinute,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (req, res) =>
        res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a minute and try again.' } }),
    }),
  );
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  api.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      server: serverName,
      uptimeSeconds: Math.round(process.uptime()),
      apiKeyConfigured: ratesService.hasKey,
      cache: ratesService.cache.stats(),
    });
  });

  api.get('/currencies', async (req, res) => {
    const data = await ratesService.getCurrencies();
    res.json({ ...data, regions: REGION_NAMES });
  });

  api.get('/rates', async (req, res) => {
    const base = parseCurrency(req.query.base, 'base', 'USD');
    res.json(await ratesService.getRatesTable(base));
  });

  api.get('/convert', async (req, res) => {
    const from = parseCurrency(req.query.from, 'from');
    const to = parseCurrency(req.query.to, 'to');
    const amount = parseAmount(req.query.amount);
    res.json(await ratesService.convert(from, to, amount));
  });

  api.get('/history', async (req, res) => {
    const base = parseCurrency(req.query.base, 'base');
    const target = parseCurrency(req.query.target, 'target');
    if (base === target) throw new AppError('Pick two different currencies', { status: 400, code: 'SAME_CURRENCY' });
    const days = parseDays(req.query.days);
    res.json(await ratesService.getHistory(base, target, days));
  });

  api.use((req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown API endpoint' } });
  });

  app.use('/api', api);
  app.use(express.static(PUBLIC_DIR, { maxAge: '1h', index: 'index.html' }));
  app.use((req, res) => res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html')));

  // Central error handler: known errors get their status/code, everything else becomes a generic 500.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const known = err instanceof AppError;
    const status = known ? err.status : 500;
    if (!known || status >= 500) logger.error?.(`[error] ${req.method} ${req.originalUrl}: ${err.message}`);
    const message = known
      ? err.message
      : 'Something went wrong on our side. Please try again.';
    res.status(status).json({
      error: {
        code: known ? err.code : 'INTERNAL_ERROR',
        message,
        retryable: known ? err.retryable : true,
      },
    });
  });

  return app;
}
