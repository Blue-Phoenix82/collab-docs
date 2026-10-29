/**
 * src/config/logger.js
 * Winston logger. JSON in production, pretty colorized in development.
 */

import { createLogger, format, transports } from 'winston';
import config from './env.js';

const { combine, timestamp, errors, json, colorize, printf } = format;

const devFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  errors({ stack: true }),
  printf(({ level, message, timestamp: ts, stack, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${ts} [${level}]: ${stack ?? message}${metaStr}`;
  }),
);

const prodFormat = combine(
  timestamp(),
  errors({ stack: true }),
  json(),
);

const logger = createLogger({
  level: config.logLevel,
  format: config.isProduction ? prodFormat : devFormat,
  defaultMeta: { service: 'collab-docs-server' },
  transports: [new transports.Console()],
  exitOnError: false,
});

export { logger };
export default logger;
