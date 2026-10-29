/**
 * src/app.js
 * Express app and HTTP/Socket.IO server factory.
 * Importing this module does not open a port; src/server.js starts listening.
 */

import 'dotenv/config';
import http from 'http';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';

import config from './config/env.js';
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

// ── Security Middleware ───────────────────────────────────────────────────────
app.use(
  helmet({
    crossOriginEmbedderPolicy: false, // Required for Swagger UI to work
  }),
);

app.use(
  cors({
    origin: config.clientOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);

// ── Body Parsing ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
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
    environment: config.nodeEnv,
  });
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
