import { Router, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { Logger } from '../../common/logger.js';
import { sendSuccess } from '../../common/response.js';
import type { ModuleRouteDefinition } from '../../common/types.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import type { RecordNotificationInput } from '../notifications/types.js';
import { extractBearerToken } from '../auth/middleware.js';
import type { AuthService } from '../auth/service.js';
import type { PublicUser } from '../auth/types.js';
import { createComplaintsRepository } from './repository.js';
import { createComplaintsService } from './service.js';
import {
  parseAddNoteInput,
  parseAssignStaffInput,
  parseCreateComplaintInput,
  parseListComplaintsQuery,
  parsePositiveId,
  parseTicketNo,
  parseTriageComplaintInput,
} from './validation.js';

export interface ComplaintsModuleOptions {
  db: DatabaseSync;
  logger: Logger;
  authService: AuthService;
  authenticate: (req: Request, res: Response, next: NextFunction) => void;
  authorize: (
    ...roles: Array<'admin' | 'operator' | 'worker' | 'citizen'>
  ) => (req: Request, res: Response, next: NextFunction) => void;
  disableRateLimit?: boolean;
  notify?: (input: RecordNotificationInput) => void;
}

export function createComplaintsModule(options: ComplaintsModuleOptions): ModuleRouteDefinition {
  const repository = createComplaintsRepository(options.db);
  repository.seedInitialComplaints();

  const service = createComplaintsService({
    repository,
    logger: options.logger,
    notify: options.notify,
  });

  const router = Router();
  const { authenticate, authorize, authService } = options;

  const submitLimiter = options.disableRateLimit
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : createRateLimiter({
        windowMs: 15 * 60 * 1000,
        maxRequests: 25,
        message: 'Too many complaint submissions. Please try again shortly.',
      });

  // Public summary & recent non-PII tickets for Control Center
  router.get('/summary', (_req, res, next) => {
    try {
      sendSuccess(res, service.getSummaryAndRecent());
    } catch (err) {
      next(err);
    }
  });

  // Public ticket tracker (no reporter contact or staff emails exposed)
  router.get('/track/:ticketNo', (req, res, next) => {
    try {
      const ticketNo = parseTicketNo(req.params.ticketNo);
      const ticket = service.trackTicket(ticketNo);
      sendSuccess(res, { ticket });
    } catch (err) {
      next(err);
    }
  });

  // Public or authenticated citizen submission
  router.post('/', submitLimiter, (req, res, next) => {
    try {
      const input = parseCreateComplaintInput(req.body);
      let reporterUser: PublicUser | null = null;
      const token = extractBearerToken(req);
      if (token) {
        try {
          reporterUser = authService.verifyToken(token).user;
        } catch {
          // Allow anonymous submission if stale token was ignored? Better fail softly as anonymous only when header absent
          reporterUser = null;
        }
      }
      const complaint = service.submitComplaint(input, reporterUser);
      sendSuccess(res, { complaint }, 201);
    } catch (err) {
      next(err);
    }
  });

  // Authenticated citizen's own complaints
  router.get('/my', authenticate, (_req, res, next) => {
    try {
      const complaints = service.listCitizenComplaints(res.locals.auth!.user.id);
      sendSuccess(res, { complaints });
    } catch (err) {
      next(err);
    }
  });

  // Assignable staff list for triage dropdown (Admin & Operator)
  router.get('/staff', authenticate, authorize('admin', 'operator'), (_req, res, next) => {
    try {
      sendSuccess(res, { staff: service.listAssignableStaff() });
    } catch (err) {
      next(err);
    }
  });

  // Staff triage queue (Admin, Operator, Worker)
  router.get(
    '/',
    authenticate,
    authorize('admin', 'operator', 'worker'),
    (req, res, next) => {
      try {
        const query = parseListComplaintsQuery(req.query as Record<string, unknown>);
        sendSuccess(res, service.listStaffComplaints(query, res.locals.auth!.user));
      } catch (err) {
        next(err);
      }
    },
  );

  // Ticket detail (Staff OR owning citizen)
  router.get('/:id', authenticate, (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'complaint id');
      const complaint = service.getComplaintDetailForUser(id, res.locals.auth!.user);
      sendSuccess(res, { complaint });
    } catch (err) {
      next(err);
    }
  });

  // Triage status / severity update (Admin, Operator, Worker)
  router.patch(
    '/:id/triage',
    authenticate,
    authorize('admin', 'operator', 'worker'),
    (req, res, next) => {
      try {
        const id = parsePositiveId(req.params.id, 'complaint id');
        const patch = parseTriageComplaintInput(req.body);
        const complaint = service.triageComplaint(id, patch, res.locals.auth!.user);
        sendSuccess(res, { complaint });
      } catch (err) {
        next(err);
      }
    },
  );

  // Assign complaint to staff (Admin & Operator)
  router.patch(
    '/:id/assign',
    authenticate,
    authorize('admin', 'operator'),
    (req, res, next) => {
      try {
        const id = parsePositiveId(req.params.id, 'complaint id');
        const { userId } = parseAssignStaffInput(req.body);
        const complaint = service.assignComplaint(id, userId, res.locals.auth!.user);
        sendSuccess(res, { complaint });
      } catch (err) {
        next(err);
      }
    },
  );

  // Add internal/timeline note (Admin, Operator, Worker)
  router.post(
    '/:id/notes',
    authenticate,
    authorize('admin', 'operator', 'worker'),
    (req, res, next) => {
      try {
        const id = parsePositiveId(req.params.id, 'complaint id');
        const { message } = parseAddNoteInput(req.body);
        const complaint = service.addNote(id, message, res.locals.auth!.user);
        sendSuccess(res, { complaint }, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  // Delete complaint (Admin only)
  router.delete('/:id', authenticate, authorize('admin'), (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'complaint id');
      service.deleteComplaint(id, res.locals.auth!.user);
      sendSuccess(res, { deleted: true, complaintId: id });
    } catch (err) {
      next(err);
    }
  });

  return {
    basePath: '/complaints',
    router,
  };
}
