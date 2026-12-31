import { Router, type NextFunction, type Request, type Response } from 'express';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { sendSuccess } from '../../common/response.js';
import type { ModuleRouteDefinition } from '../../common/types.js';
import { parseGenerateInsightsInput } from './validation.js';
import type { AiService } from './service.js';

export interface AiModuleOptions {
  service: AiService;
  disableRateLimit?: boolean;
  authenticate: (req: Request, res: Response, next: NextFunction) => void;
  authorize: (
    ...roles: Array<'admin' | 'operator' | 'worker' | 'citizen'>
  ) => (req: Request, res: Response, next: NextFunction) => void;
}

export function createAiModule(options: AiModuleOptions): ModuleRouteDefinition {
  const router = Router();
  const { authenticate, authorize, service } = options;

  const insightsLimiter = options.disableRateLimit
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : createRateLimiter({
        windowMs: 5 * 60 * 1000,
        maxRequests: 6,
        message: 'AI briefing requests are rate limited. Please retry in a few minutes.',
      });

  // Public capability probe used by the System & API monitor (no secrets exposed).
  router.get('/status', (_req, res, next) => {
    try {
      sendSuccess(res, { ai: service.getStatus() });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/insights',
    insightsLimiter,
    authenticate,
    authorize('admin', 'operator'),
    async (req, res, next) => {
      try {
        const input = parseGenerateInsightsInput(req.body);
        const insights = await service.generateInsights(input);
        sendSuccess(res, { insights });
      } catch (err) {
        next(err);
      }
    },
  );

  return {
    basePath: '/ai',
    router,
  };
}
