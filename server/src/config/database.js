/**
 * src/config/database.js
 * Prisma client singleton. Reuses the same instance across hot-reloads.
 */

import { PrismaClient } from '@prisma/client';
import config from './env.js';
import { logger } from './logger.js';

const globalForPrisma = /** @type {any} */ (globalThis);

const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: config.isDevelopment
      ? [
          { level: 'query', emit: 'event' },
          { level: 'warn', emit: 'event' },
          { level: 'error', emit: 'event' },
        ]
      : [
          { level: 'warn', emit: 'event' },
          { level: 'error', emit: 'event' },
        ],
  });

if (config.isDevelopment) {
  prisma.$on('query', (e) => {
    logger.debug('Prisma query', { query: e.query, duration: e.duration });
  });
}

prisma.$on('warn', (e) => logger.warn('Prisma warning', { message: e.message }));
prisma.$on('error', (e) => logger.error('Prisma error', { message: e.message }));

if (!config.isProduction) {
  globalForPrisma.prisma = prisma;
}

export { prisma };
export default prisma;
