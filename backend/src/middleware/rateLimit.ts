import type { NextFunction, Request, Response } from 'express';
import { TooManyRequestsError } from '../common/errors.js';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  message?: string;
}

/**
 * Lightweight in-memory fixed-window rate limiter keyed by client IP.
 * Suitable for protecting authentication endpoints on a single-node instance.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const { windowMs, maxRequests, message } = options;
  const buckets = new Map<string, Bucket>();
  let lastPrune = Date.now();

  return function rateLimiter(req: Request, res: Response, next: NextFunction): void {
    const now = Date.now();

    if (now - lastPrune > windowMs) {
      for (const [key, entry] of buckets) {
        if (entry.resetAt <= now) {
          buckets.delete(key);
        }
      }
      lastPrune = now;
    }

    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const current = buckets.get(key);

    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - 1)));
      next();
      return;
    }

    current.count += 1;
    const remaining = Math.max(0, maxRequests - current.count);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (current.count > maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(
        new TooManyRequestsError(
          message ?? 'Too many attempts. Please wait and try again.',
          { retryAfterSeconds },
        ),
      );
      return;
    }

    next();
  };
}
