/**
 * src/server.js
 * Process entry point. Starts the HTTP/Socket.IO server and owns process-level
 * lifecycle handling. Keeping this separate from app.js means tests can import
 * the Express app without opening a port.
 */

import { httpServer } from './app.js';
import config from './config/env.js';
import logger from './config/logger.js';
import prisma from './config/database.js';
import { flushAllRooms } from './services/collaboration-persistence.service.js';

const PORT = config.port;

httpServer.listen(PORT, () => {
  logger.info('Server started', {
    port: PORT,
    environment: config.nodeEnv,
    docsUrl: `http://localhost:${PORT}/api/docs`,
  });
});

async function gracefulShutdown(signal) {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  try {
    const flushed = await flushAllRooms();
    logger.info('Collaboration rooms flushed.', { success: flushed });
  } catch (err) {
    logger.error('Error flushing collaboration rooms', { error: err.message });
  }

  httpServer.close(async () => {
    logger.info('HTTP server closed.');

    try {
      await prisma.$disconnect();
      logger.info('Database connection closed.');
    } catch (err) {
      logger.error('Error disconnecting from database', { error: err.message });
    }

    logger.info('Graceful shutdown complete.');
    process.exit(0);
  });

  // Force exit after 10 seconds if graceful shutdown hangs.
  setTimeout(() => {
    logger.error('Forced shutdown after timeout.');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { reason: String(reason) });
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { error: err.message, stack: err.stack });
  process.exit(1);
});
