import { Router, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { ForbiddenError, UnauthorizedError } from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import { sendSuccess } from '../../common/response.js';
import type { ModuleRouteDefinition } from '../../common/types.js';
import type { RecordNotificationInput } from '../notifications/types.js';
import { extractBearerToken } from '../auth/middleware.js';
import type { AuthService } from '../auth/service.js';
import { createBinsRepository } from './repository.js';
import { createBinsService } from './service.js';
import {
  parseAlertStatus,
  parseCreateBinInput,
  parseIngestTelemetryInput,
  parseListBinsQuery,
  parsePositiveId,
  parseUpdateBinInput,
} from './validation.js';

export interface BinsModuleOptions {
  db: DatabaseSync;
  logger: Logger;
  authService: AuthService;
  authenticate: (req: Request, res: Response, next: NextFunction) => void;
  authorize: (
    ...roles: Array<'admin' | 'operator' | 'worker' | 'citizen'>
  ) => (req: Request, res: Response, next: NextFunction) => void;
  notify?: (input: RecordNotificationInput) => void;
}

export function createBinsModule(options: BinsModuleOptions): ModuleRouteDefinition {
  const repository = createBinsRepository(options.db);
  repository.seedInitialBins();

  const service = createBinsService({
    repository,
    logger: options.logger,
    notify: options.notify,
  });

  const router = Router();
  const { authenticate, authorize, authService } = options;

  // Public infrastructure read routes (no personal data or sensor keys exposed)
  router.get('/', (req, res, next) => {
    try {
      const query = parseListBinsQuery(req.query as Record<string, unknown>);
      sendSuccess(res, service.listBins(query));
    } catch (err) {
      next(err);
    }
  });

  router.get('/summary', (_req, res, next) => {
    try {
      sendSuccess(res, { summary: service.getSummary() });
    } catch (err) {
      next(err);
    }
  });

  router.get('/alerts', (req, res, next) => {
    try {
      const status =
        typeof req.query.status === 'string' && req.query.status.trim() !== '' && req.query.status !== 'all'
          ? parseAlertStatus(req.query.status.trim())
          : undefined;
      const binId =
        typeof req.query.binId === 'string' && req.query.binId.trim() !== ''
          ? parsePositiveId(req.query.binId.trim(), 'binId')
          : undefined;
      const alerts = service.listAlerts({ status, binId });
      sendSuccess(res, { alerts });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/alerts/:alertId/acknowledge',
    authenticate,
    authorize('admin', 'operator', 'worker'),
    (req, res, next) => {
      try {
        const alertId = parsePositiveId(req.params.alertId, 'alertId');
        const alert = service.acknowledgeAlert(alertId, res.locals.auth!.user.id);
        sendSuccess(res, { alert });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/alerts/:alertId/resolve',
    authenticate,
    authorize('admin', 'operator', 'worker'),
    (req, res, next) => {
      try {
        const alertId = parsePositiveId(req.params.alertId, 'alertId');
        const alert = service.resolveAlert(alertId);
        sendSuccess(res, { alert });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/:id', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'bin id');
      const bin = service.getBinDetail(id);
      sendSuccess(res, { bin });
    } catch (err) {
      next(err);
    }
  });

  // Protected bin management (Admin & Operator)
  router.post('/', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      const input = parseCreateBinInput(req.body);
      const result = service.createBin(input, res.locals.auth!.user.id);
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', authenticate, authorize('admin', 'operator'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'bin id');
      const patch = parseUpdateBinInput(req.body);
      const bin = service.updateBin(id, patch, res.locals.auth!.user.id);
      sendSuccess(res, { bin });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/rotate-key', authenticate, authorize('admin'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'bin id');
      const result = service.rotateSensorKey(id, res.locals.auth!.user.id);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', authenticate, authorize('admin'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'bin id');
      service.deleteBin(id, res.locals.auth!.user.id);
      sendSuccess(res, { deleted: true, binId: id });
    } catch (err) {
      next(err);
    }
  });

  // Empty bin action (Admin, Operator, Worker)
  router.post(
    '/:id/empty',
    authenticate,
    authorize('admin', 'operator', 'worker'),
    (req, res, next) => {
      try {
        const id = parsePositiveId(req.params.id, 'bin id');
        const bin = service.markBinEmptied(id, res.locals.auth!.user.id);
        sendSuccess(res, { bin });
      } catch (err) {
        next(err);
      }
    },
  );

  // Telemetry ingestion: accepts EITHER per-bin X-Sensor-Key OR RBAC staff Bearer token
  router.post('/:id/telemetry', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'bin id');
      const input = parseIngestTelemetryInput(req.body);

      const sensorKey = req.header('x-sensor-key')?.trim();
      if (sensorKey) {
        service.verifySensorKey(id, sensorKey);
        const bin = service.ingestTelemetry(id, input, 'device', null);
        sendSuccess(res, { bin }, 201);
        return;
      }

      const token = extractBearerToken(req);
      if (!token) {
        throw new UnauthorizedError(
          'Provide either X-Sensor-Key (IoT device) or staff Authorization Bearer token',
        );
      }

      const auth = authService.verifyToken(token);
      if (
        auth.user.role !== 'admin' &&
        auth.user.role !== 'operator' &&
        auth.user.role !== 'worker'
      ) {
        throw new ForbiddenError('Staff role (admin, operator, or worker) required to record telemetry');
      }

      const bin = service.ingestTelemetry(id, input, 'operator', auth.user.id);
      sendSuccess(res, { bin }, 201);
    } catch (err) {
      next(err);
    }
  });

  return {
    basePath: '/bins',
    router,
  };
}
