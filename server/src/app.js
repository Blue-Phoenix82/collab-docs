/**
 * src/app.js
 * Express app and HTTP/Socket.IO server factory.
 * Importing this module does not open a port; src/server.js starts listening.
 */

import 'dotenv/config';
import http from 'http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';

import config from './config/env.js';
import prisma from './config/database.js';
import logger from './config/logger.js';
import { swaggerSpec } from './api-docs/swagger.js';
import { initializeWebSocket } from './websocket/index.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/auth.routes.js';
import documentRoutes from './routes/document.routes.js';
import sharingRoutes from './routes/sharing.routes.js';
import revisionRoutes from './routes/revision.routes.js';

// ── App + HTTP Server ─────────────────────────────────────────────────────────
const app = express();
const httpServer = http.createServer(app);

// Behind nginx/Docker, rate limiting needs the real client IP.
if (config.trustProxy !== false) {
  app.set('trust proxy', config.trustProxy);
}

// ── Security Middleware ───────────────────────────────────────────────────────
app.use(
  helmet({
    crossOriginEmbedderPolicy: false, // Required for Swagger UI to work
  }),
);

app.use(
  cors({
    origin: config.clientOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    optionsSuccessStatus: 204,
  }),
);

// ── Body Parsing ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser(config.cookieSecret));

// ── HTTP Logging ──────────────────────────────────────────────────────────────
if (config.isDevelopment) {
  app.use(morgan('dev'));
} else {
  app.use(
    morgan('combined', {
      stream: { write: (msg) => logger.info(msg.trim()) },
    }),
  );
}

// ── Rate Limiting ─────────────────────────────────────────────────────────────
app.use('/api', apiLimiter);

// ── Health Check ──────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Server is healthy.',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    environment: config.nodeEnv,
  });
});

// Readiness includes the dependency the server cannot serve without.
app.get('/health/ready', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.status(200).json({
      success: true,
      message: 'Server is ready.',
      timestamp: new Date().toISOString(),
      checks: { database: 'up' },
    });
  } catch (err) {
    logger.error('Readiness check failed', { error: err.message });
    return res.status(503).json({
      success: false,
      message: 'Server is not ready.',
      timestamp: new Date().toISOString(),
      checks: { database: 'down' },
    });
  }
});

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/documents', documentRoutes);

// Sharing routes are mounted under /api/documents/:id/share
// mergeParams: true on the sharing router handles :id
app.use('/api/documents/:id/share', sharingRoutes);

// Revision routes mounted under /api/documents/:id/revisions
app.use('/api/documents/:id/revisions', revisionRoutes);

// ── Swagger UI ────────────────────────────────────────────────────────────────
app.use(
  '/api/docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    customSiteTitle: 'Collaborative Docs API',
    swaggerOptions: { persistAuthorization: true },
  }),
);

// Serve raw spec for tooling
app.get('/api/docs.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerSpec);
});

// ── Static Client (production single-origin deployment) ───────────────────────
// Render serves the API, Socket.IO, and the built React app from this one
// process. In development Vite owns the client, so this block is skipped.
const clientDistPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../client/dist',
);

if (config.isProduction) {
  if (existsSync(clientDistPath)) {
    app.use(
      express.static(clientDistPath, {
        index: false,
        setHeaders(res, filePath) {
          // Vite emits content-hashed filenames under /assets, so they can be
          // cached indefinitely. index.html is handled separately below.
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );

    // SPA fallback for client-side routes. API, Socket.IO, and health routes
    // keep their own handlers so unknown endpoints still return JSON 404s.
    app.get('*', (req, res, next) => {
      if (
        req.path === '/api' ||
        req.path.startsWith('/api/') ||
        req.path === '/socket.io' ||
        req.path.startsWith('/socket.io/') ||
        req.path === '/health' ||
        req.path.startsWith('/health/')
      ) {
        return next();
      }

      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  } else {
    logger.warn(
      `Client build not found at ${clientDistPath}. Run "npm run build" before starting in production.`,
    );
  }
}

// ── 404 Handler ───────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'The requested endpoint does not exist.',
  });
});

// ── Global Error Handler ──────────────────────────────────────────────────────
app.use(errorHandler);

// ── WebSocket (Socket.IO) ─────────────────────────────────────────────────────
// Initialised on the HTTP server at import time, but the server is not started
// here. This allows tests to import the app without opening a port.
initializeWebSocket(httpServer);

export { app, httpServer };
export default app;
