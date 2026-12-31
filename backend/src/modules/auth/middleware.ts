import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../common/errors.js';
import type { AuthService } from './service.js';
import type { AuthenticatedContext, UserRole } from './types.js';

declare global {
  namespace Express {
    interface Locals {
      auth?: AuthenticatedContext;
      authToken?: string;
    }
  }
}

export function extractBearerToken(req: Request): string | undefined {
  const header = req.header('authorization');
  if (!header) {
    return undefined;
  }
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim();
}

export function createAuthMiddleware(authService: AuthService) {
  function authenticate(req: Request, res: Response, next: NextFunction): void {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        throw new UnauthorizedError('Authentication required');
      }
      const context = authService.verifyToken(token);
      res.locals.auth = context;
      res.locals.authToken = token;
      next();
    } catch (err) {
      next(err);
    }
  }

  function authorize(...allowedRoles: readonly UserRole[]) {
    return function roleGuard(_req: Request, res: Response, next: NextFunction): void {
      const auth = res.locals.auth;
      if (!auth) {
        next(new UnauthorizedError('Authentication required'));
        return;
      }
      if (!allowedRoles.includes(auth.user.role)) {
        next(
          new ForbiddenError(
            `This action requires one of the following roles: ${allowedRoles.join(', ')}`,
          ),
        );
        return;
      }
      next();
    };
  }

  return { authenticate, authorize };
}
