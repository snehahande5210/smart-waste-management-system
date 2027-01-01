import type { NextFunction, Request, Response } from 'express';

const ALLOWED_METHODS = 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS';
const ALLOWED_HEADERS = 'Content-Type,Authorization,X-Request-Id,X-Tracking-Token,X-Sensor-Key';

export function createCorsMiddleware(allowedOrigins: readonly string[]) {
  const allowedSet = new Set(allowedOrigins);
  const allowAll = allowedSet.has('*');

  return function corsMiddleware(req: Request, res: Response, next: NextFunction): void {
    if (allowedSet.size === 0) {
      next();
      return;
    }

    const origin = req.header('origin');
    if (origin && (allowAll || allowedSet.has(origin))) {
      res.setHeader('Access-Control-Allow-Origin', allowAll ? '*' : origin);
      if (!allowAll) {
        res.setHeader('Vary', 'Origin');
      }
      res.setHeader('Access-Control-Allow-Methods', ALLOWED_METHODS);
      res.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);
      res.setHeader('Access-Control-Expose-Headers', 'X-Request-Id');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}
