/**
 * src/services/auth.service.js
 * Authentication business logic.
 * Handles register, login, token refresh, and logout flows.
 */

import prisma from '../config/database.js';
import { hashPassword, comparePassword, hashRefreshToken } from '../utils/hash.js';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../utils/jwt.js';
import { AppError } from '../utils/AppError.js';
import logger from '../config/logger.js';

/**
 * Registers a new user.
 * @param {string} name
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ user: object, accessToken: string, refreshToken: string }>}
 */
export async function registerUser(name, email, password) {
  // Check for existing email
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError('An account with this email already exists.', 409);
  }

  const passwordHash = await hashPassword(password);

  const user = await prisma.user.create({
    data: { name, email, passwordHash },
    select: { id: true, name: true, email: true, createdAt: true },
  });

  logger.info('User registered', { userId: user.id });

  const tokenPayload = { id: user.id, email: user.email, name: user.name };
  const accessToken = generateAccessToken(tokenPayload);
  const refreshToken = generateRefreshToken({ id: user.id, email: user.email });

  // Persist refresh token
  await _storeRefreshToken(user.id, refreshToken);

  return { user, accessToken, refreshToken };
}

/**
 * Logs in an existing user.
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ user: object, accessToken: string, refreshToken: string }>}
 */
export async function loginUser(email, password) {
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    throw new AppError('Invalid email or password.', 401);
  }

  const isValid = await comparePassword(password, user.passwordHash);
  if (!isValid) {
    logger.warn('Failed login attempt', { email });
    throw new AppError('Invalid email or password.', 401);
  }

  const safeUser = { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt };

  const tokenPayload = { id: user.id, email: user.email, name: user.name };
  const accessToken = generateAccessToken(tokenPayload);
  const refreshToken = generateRefreshToken({ id: user.id, email: user.email });

  await _storeRefreshToken(user.id, refreshToken);

  logger.info('User logged in', { userId: user.id });

  return { user: safeUser, accessToken, refreshToken };
}

/**
 * Issues new access + refresh tokens using a valid refresh token.
 * Rotates the refresh token (old one is revoked).
 * @param {string} refreshToken
 * @returns {Promise<{ accessToken: string, refreshToken: string }>}
 */
export async function refreshTokens(refreshToken) {
  // Verify JWT signature first
  try {
    verifyRefreshToken(refreshToken);
  } catch {
    throw new AppError('Invalid or expired refresh token.', 401);
  }

  // Check token exists in DB and is not revoked. Only the hash is stored.
  const tokenHash = hashRefreshToken(refreshToken);
  const storedToken = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  if (!storedToken || storedToken.revoked) {
    throw new AppError('Refresh token has been revoked.', 401);
  }

  if (storedToken.expiresAt < new Date()) {
    throw new AppError('Refresh token has expired.', 401);
  }

  // Revoke the old token atomically. If another request already rotated it,
  // this update matches zero rows and the replay is rejected.
  const revoked = await prisma.refreshToken.updateMany({
    where: { id: storedToken.id, revoked: false },
    data: { revoked: true },
  });

  if (revoked.count !== 1) {
    throw new AppError('Refresh token has been revoked.', 401);
  }

  // Issue new tokens
  const { user } = storedToken;
  const newAccessToken = generateAccessToken({ id: user.id, email: user.email, name: user.name });
  const newRefreshToken = generateRefreshToken({ id: user.id, email: user.email });

  await _storeRefreshToken(user.id, newRefreshToken);

  logger.info('Tokens refreshed', { userId: user.id });

  return { accessToken: newAccessToken, refreshToken: newRefreshToken };
}

/**
 * Revokes a refresh token (logout).
 * @param {string} refreshToken
 * @returns {Promise<void>}
 */
export async function logoutUser(refreshToken) {
  if (!refreshToken) return;

  try {
    const tokenHash = hashRefreshToken(refreshToken);
    await prisma.refreshToken.updateMany({
      where: { tokenHash, revoked: false },
      data: { revoked: true },
    });
    logger.info('User logged out — refresh token revoked');
  } catch (err) {
    // Non-fatal: token may not exist
    logger.warn('Logout: refresh token not found or already revoked', { error: err.message });
  }
}

/**
 * Stores a refresh token in the database.
 * @param {string} userId
 * @param {string} token
 */
async function _storeRefreshToken(userId, token) {
  // Calculate expiry from JWT (7 days default)
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const tokenHash = hashRefreshToken(token);

  await prisma.refreshToken.create({
    data: { userId, tokenHash, expiresAt },
  });

  // Clean up old revoked tokens for this user (keep DB tidy)
  await prisma.refreshToken.deleteMany({
    where: {
      userId,
      revoked: true,
      expiresAt: { lt: new Date() },
    },
  }).catch(() => {}); // Non-fatal cleanup
}
