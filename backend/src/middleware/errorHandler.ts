import type { NextFunction, Request, Response } from 'express';
import { AppError, NotFoundError } from '../common/errors.js';
import type { Logger } from '../common/logger.js';
import { sendError } from '../common/response.js';

interface BodyParserSyntaxError extends SyntaxError {
  status?: number;
  type?: string;
}

function isMalformedJsonError(err: unknown): err is BodyParserSyntaxError {
  return (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as BodyParserSyntaxError).status === 400 &&
    'body' in err
  );
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl || req.url}`));
}

export interface ErrorHandlerOptions {
  logger: Logger;
  isProduction: boolean;
}

export function createErrorHandler({ logger, isProduction }: ErrorHandlerOptions) {
  return function errorHandler(
    err: unknown,
    req: Request,
    res: Response,
    next: NextFunction,
  ): void {
    if (res.headersSent) {
      next(err);
      return;
    }

    const requestId = res.locals.requestId;

    if (err instanceof AppError) {
      if (!err.isOperational || err.statusCode >= 500) {
        logger.error('Application error', {
          requestId,
          code: err.code,
          statusCode: err.statusCode,
          method: req.method,
          path: req.originalUrl || req.url,
          err,
        });
      }

      const message =
        isProduction && !err.isOperational ? 'Internal server error' : err.message;
      const details = isProduction && !err.isOperational ? undefined : err.details;

      sendError(res, err.statusCode, { code: err.code, message, details }, requestId);
      return;
    }

    if (isMalformedJsonError(err)) {
      sendError(
        res,
        400,
        { code: 'INVALID_JSON', message: 'Request body contains invalid JSON' },
        requestId,
      );
      return;
    }

    logger.error('Unhandled error', {
      requestId,
      method: req.method,
      path: req.originalUrl || req.url,
      err,
    });

    sendError(
      res,
      500,
      {
        code: 'INTERNAL_SERVER_ERROR',
        message: isProduction
          ? 'Internal server error'
          : err instanceof Error
            ? err.message
            : 'Internal server error',
      },
      requestId,
    );
  };
}
