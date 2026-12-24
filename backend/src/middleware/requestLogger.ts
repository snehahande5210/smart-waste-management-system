import type { NextFunction, Request, Response } from 'express';
import type { Logger } from '../common/logger.js';

export function createRequestLoggerMiddleware(logger: Logger) {
  return function requestLogger(req: Request, res: Response, next: NextFunction): void {
    const start = performance.now();

    res.on('finish', () => {
      const durationMs = Number((performance.now() - start).toFixed(2));
      const meta = {
        requestId: res.locals.requestId,
        method: req.method,
        path: req.originalUrl || req.url,
        statusCode: res.statusCode,
        durationMs,
      };

      if (res.statusCode >= 500) {
        logger.error('HTTP request completed with server error', meta);
      } else if (res.statusCode >= 400) {
        logger.warn('HTTP request completed with client error', meta);
      } else {
        logger.info('HTTP request completed', meta);
      }
    });

    next();
  };
}
