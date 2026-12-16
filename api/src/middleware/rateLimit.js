import { rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/errors.js';

export function createRateLimiter(limitPerMinute) {
  return rateLimit({
    windowMs: 60_000,
    limit: limitPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res, next) =>
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests. Please wait a minute and try again.')),
  });
}
