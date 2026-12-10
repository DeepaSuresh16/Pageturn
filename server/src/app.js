import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { api } from './routes/api.js';
import { HttpError, errors } from './middleware/http.js';
import { createStorage } from './storage/index.js';

const website = fileURLToPath(new URL('../../client/dist/', import.meta.url));
const index = path.join(website, 'index.html');

export function createApp(config, storage = createStorage(config)) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ strictTransportSecurity: config.NODE_ENV === 'production' ? undefined : false }));
  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true, allowedHeaders: ['Content-Type', 'X-PageTurn', 'Range'],
    exposedHeaders: ['Accept-Ranges', 'Content-Range', 'Content-Length'] }));
  app.use('/api', (req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
        (req.get('Origin') !== config.CLIENT_ORIGIN || req.get('X-PageTurn') !== '1')) {
      throw new HttpError(403, 'Request origin could not be verified.', 'CSRF');
    }
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '64kb' }), cookieParser());
  app.use('/api', api(config, storage));
  if (config.SERVE_CLIENT) {
    if (!existsSync(index)) throw new Error('Build client/dist before starting the hosted web app.');
    app.use('/api', () => { throw new HttpError(404, 'Endpoint not found.', 'NOT_FOUND'); });
    app.use('/assets', express.static(path.join(website, 'assets'), { fallthrough: false, immutable: true, maxAge: '1y' }));
    app.use(express.static(website, { index: false, redirect: false }));
    app.get('/{*route}', (req, res, next) => {
      if (!req.accepts('html') || path.extname(req.path)) return next();
      res.set('Cache-Control', 'no-cache').sendFile(index);
    });
  }
  app.use(() => { throw new HttpError(404, 'Endpoint not found.', 'NOT_FOUND'); });
  app.use(errors);
  return app;
}
