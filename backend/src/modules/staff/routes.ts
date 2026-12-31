import { Router, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { Logger } from '../../common/logger.js';
import { sendSuccess } from '../../common/response.js';
import type { ModuleRouteDefinition } from '../../common/types.js';
import { createStaffRepository } from './repository.js';
import { createStaffService } from './service.js';
import {
  parseCreateAdminInput,
  parseCreateStaffInput,
  parseCreateSupervisorInput,
  parseListFilterQuery,
  parsePositiveId,
  parseUpdateAdminInput,
  parseUpdateDepartmentInput,
  parseUpdateStaffInput,
  parseUpdateSupervisorInput,
} from './validation.js';

export interface StaffModuleOptions {
  db: DatabaseSync;
  logger: Logger;
  authenticate: (req: Request, res: Response, next: NextFunction) => void;
  authorize: (
    ...roles: Array<'admin' | 'operator' | 'worker' | 'citizen'>
  ) => (req: Request, res: Response, next: NextFunction) => void;
}

export function createStaffModule(options: StaffModuleOptions): ModuleRouteDefinition {
  const repository = createStaffRepository(options.db);
  repository.seedInitialData();

  const service = createStaffService({
    repository,
    logger: options.logger,
  });

  const router = Router();
  // Strict access control: only authorized Admin users can access or manage municipal records.
  router.use(options.authenticate, options.authorize('admin'));

  // ---- Department, Wards & Overview Summary ----

  router.get('/overview', (_req, res, next) => {
    try {
      sendSuccess(res, service.getOverview());
    } catch (err) {
      next(err);
    }
  });

  router.patch('/department', (req, res, next) => {
    try {
      const input = parseUpdateDepartmentInput(req.body);
      const department = service.updateDepartment(input, res.locals.auth!.user.id);
      sendSuccess(res, { department });
    } catch (err) {
      next(err);
    }
  });

  // ---- Admins ----

  router.get('/admins', (req, res, next) => {
    try {
      const search =
        typeof req.query.search === 'string' && req.query.search.trim().length > 0
          ? req.query.search.trim().slice(0, 80)
          : undefined;
      sendSuccess(res, { admins: service.listAdmins(search) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admins', (req, res, next) => {
    try {
      const input = parseCreateAdminInput(req.body);
      const admin = service.createAdmin(input, res.locals.auth!.user.id);
      sendSuccess(res, { admin }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admins/:id', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'admin id');
      const patch = parseUpdateAdminInput(req.body);
      const admin = service.updateAdmin(id, patch, res.locals.auth!.user.id);
      sendSuccess(res, { admin });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/admins/:id', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'admin id');
      service.deleteAdmin(id, res.locals.auth!.user.id);
      sendSuccess(res, { deleted: true, adminId: id });
    } catch (err) {
      next(err);
    }
  });

  // ---- Supervisors ----

  router.get('/supervisors', (req, res, next) => {
    try {
      const query = parseListFilterQuery(req.query as Record<string, unknown>);
      sendSuccess(res, { supervisors: service.listSupervisors(query) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/supervisors', (req, res, next) => {
    try {
      const input = parseCreateSupervisorInput(req.body);
      const supervisor = service.createSupervisor(input, res.locals.auth!.user.id);
      sendSuccess(res, { supervisor }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/supervisors/:id', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'supervisor id');
      const patch = parseUpdateSupervisorInput(req.body);
      const supervisor = service.updateSupervisor(id, patch, res.locals.auth!.user.id);
      sendSuccess(res, { supervisor });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/supervisors/:id', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'supervisor id');
      service.deleteSupervisor(id, res.locals.auth!.user.id);
      sendSuccess(res, { deleted: true, supervisorId: id });
    } catch (err) {
      next(err);
    }
  });

  // ---- Collection Staff ----

  router.get('/staff', (req, res, next) => {
    try {
      const query = parseListFilterQuery(req.query as Record<string, unknown>);
      sendSuccess(res, { staff: service.listStaff(query) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/staff', (req, res, next) => {
    try {
      const input = parseCreateStaffInput(req.body);
      const staffMember = service.createStaff(input, res.locals.auth!.user.id);
      sendSuccess(res, { staffMember }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/staff/:id', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'staff id');
      const patch = parseUpdateStaffInput(req.body);
      const staffMember = service.updateStaff(id, patch, res.locals.auth!.user.id);
      sendSuccess(res, { staffMember });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/staff/:id', (req, res, next) => {
    try {
      const id = parsePositiveId(req.params.id, 'staff id');
      service.deleteStaff(id, res.locals.auth!.user.id);
      sendSuccess(res, { deleted: true, staffId: id });
    } catch (err) {
      next(err);
    }
  });

  return {
    basePath: '/staff-management',
    router,
  };
}
