import { BadRequestError, ConflictError, NotFoundError } from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import type { StaffRepository } from './repository.js';
import type {
  CreateAdminInput,
  CreateStaffInput,
  CreateSupervisorInput,
  ListFilterQuery,
  MunicipalAdminRecord,
  MunicipalDepartmentRecord,
  MunicipalOverviewSummary,
  MunicipalStaffRecord,
  MunicipalSupervisorRecord,
  MunicipalWardRecord,
  UpdateAdminInput,
  UpdateDepartmentInput,
  UpdateStaffInput,
  UpdateSupervisorInput,
} from './types.js';

function isUniqueError(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

export function createStaffService(options: { repository: StaffRepository; logger: Logger }) {
  const { repository, logger } = options;

  return {
    getOverview(): {
      department: MunicipalDepartmentRecord;
      wards: MunicipalWardRecord[];
      summary: MunicipalOverviewSummary;
    } {
      return {
        department: repository.getDepartment(),
        wards: repository.listWards(),
        summary: repository.getSummary(),
      };
    },

    updateDepartment(
      input: UpdateDepartmentInput,
      actorUserId: number,
    ): MunicipalDepartmentRecord {
      const updated = repository.updateDepartment(input, actorUserId, new Date().toISOString());
      logger.info('Municipal department details updated', { actorUserId });
      return updated;
    },

    // ---- Admins ----

    listAdmins(search?: string): MunicipalAdminRecord[] {
      return repository.listAdmins(search);
    },

    createAdmin(input: CreateAdminInput, actorUserId: number): MunicipalAdminRecord {
      try {
        const record = repository.createAdmin(input);
        logger.info('Municipal admin created', {
          actorUserId,
          adminCode: record.adminCode,
        });
        return record;
      } catch (err) {
        if (isUniqueError(err)) {
          throw new ConflictError('An admin with this Admin ID or email already exists');
        }
        throw err;
      }
    },

    updateAdmin(
      id: number,
      patch: UpdateAdminInput,
      actorUserId: number,
    ): MunicipalAdminRecord {
      if (!repository.findAdminById(id)) {
        throw new NotFoundError('Municipal admin record not found');
      }
      try {
        const updated = repository.updateAdmin(id, patch, new Date().toISOString());
        logger.info('Municipal admin updated', { actorUserId, adminId: id });
        return updated;
      } catch (err) {
        if (isUniqueError(err)) {
          throw new ConflictError('Another admin already uses this email address');
        }
        throw err;
      }
    },

    deleteAdmin(id: number, actorUserId: number): void {
      if (!repository.findAdminById(id)) {
        throw new NotFoundError('Municipal admin record not found');
      }
      repository.deleteAdmin(id);
      logger.info('Municipal admin deleted', { actorUserId, adminId: id });
    },

    // ---- Supervisors ----

    listSupervisors(query: ListFilterQuery): MunicipalSupervisorRecord[] {
      return repository.listSupervisors(query);
    },

    createSupervisor(
      input: CreateSupervisorInput,
      actorUserId: number,
    ): MunicipalSupervisorRecord {
      if (!repository.wardExists(input.wardId)) {
        throw new BadRequestError('Assigned ward does not exist');
      }
      if (input.adminId !== null && !repository.adminExists(input.adminId)) {
        throw new BadRequestError('Reporting admin does not exist');
      }
      try {
        const record = repository.createSupervisor(input);
        logger.info('Municipal supervisor created', {
          actorUserId,
          supervisorCode: record.supervisorCode,
        });
        return record;
      } catch (err) {
        if (isUniqueError(err)) {
          throw new ConflictError('A supervisor with this Supervisor ID already exists');
        }
        throw err;
      }
    },

    updateSupervisor(
      id: number,
      patch: UpdateSupervisorInput,
      actorUserId: number,
    ): MunicipalSupervisorRecord {
      if (!repository.findSupervisorById(id)) {
        throw new NotFoundError('Supervisor record not found');
      }
      if (patch.wardId !== undefined && !repository.wardExists(patch.wardId)) {
        throw new BadRequestError('Assigned ward does not exist');
      }
      if (patch.adminId !== undefined && patch.adminId !== null && !repository.adminExists(patch.adminId)) {
        throw new BadRequestError('Reporting admin does not exist');
      }
      const updated = repository.updateSupervisor(id, patch, new Date().toISOString());
      logger.info('Municipal supervisor updated', { actorUserId, supervisorId: id });
      return updated;
    },

    deleteSupervisor(id: number, actorUserId: number): void {
      if (!repository.findSupervisorById(id)) {
        throw new NotFoundError('Supervisor record not found');
      }
      repository.deleteSupervisor(id);
      logger.info('Municipal supervisor deleted', { actorUserId, supervisorId: id });
    },

    // ---- Staff ----

    listStaff(query: ListFilterQuery): MunicipalStaffRecord[] {
      return repository.listStaff(query);
    },

    createStaff(input: CreateStaffInput, actorUserId: number): MunicipalStaffRecord {
      if (!repository.wardExists(input.wardId)) {
        throw new BadRequestError('Assigned ward does not exist');
      }
      if (input.supervisorId !== null && !repository.supervisorExists(input.supervisorId)) {
        throw new BadRequestError('Assigned supervisor does not exist');
      }
      try {
        const record = repository.createStaff(input);
        logger.info('Municipal staff created', {
          actorUserId,
          staffCode: record.staffCode,
        });
        return record;
      } catch (err) {
        if (isUniqueError(err)) {
          throw new ConflictError('A staff member with this Staff ID already exists');
        }
        throw err;
      }
    },

    updateStaff(
      id: number,
      patch: UpdateStaffInput,
      actorUserId: number,
    ): MunicipalStaffRecord {
      if (!repository.findStaffById(id)) {
        throw new NotFoundError('Staff record not found');
      }
      if (patch.wardId !== undefined && !repository.wardExists(patch.wardId)) {
        throw new BadRequestError('Assigned ward does not exist');
      }
      if (
        patch.supervisorId !== undefined &&
        patch.supervisorId !== null &&
        !repository.supervisorExists(patch.supervisorId)
      ) {
        throw new BadRequestError('Assigned supervisor does not exist');
      }
      const updated = repository.updateStaff(id, patch, new Date().toISOString());
      logger.info('Municipal staff updated', { actorUserId, staffId: id });
      return updated;
    },

    deleteStaff(id: number, actorUserId: number): void {
      if (!repository.findStaffById(id)) {
        throw new NotFoundError('Staff record not found');
      }
      repository.deleteStaff(id);
      logger.info('Municipal staff deleted', { actorUserId, staffId: id });
    },
  };
}

export type StaffService = ReturnType<typeof createStaffService>;
