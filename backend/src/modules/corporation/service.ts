import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import type { PublicUser } from '../auth/types.js';
import type { PickupStatus } from '../collections/types.js';
import type { CorporationRepository } from './repository.js';
import type {
  RoleDashboardPayload,
  UpdateCorporationInput,
} from './types.js';

const ROLE_LABELS = {
  admin: 'Municipal Admin',
  operator: 'Ward Officer',
  worker: 'Collection Staff',
  citizen: 'Citizen',
} as const;

export function createCorporationService(options: {
  repository: CorporationRepository;
  logger: Logger;
}) {
  const { repository, logger } = options;

  return {
    getAuthoritySummary() {
      return {
        corporation: repository.getCorporation(),
        hierarchy: repository.getHierarchySummary(),
      };
    },

    updateAuthority(input: UpdateCorporationInput, actorUserId: number) {
      const updated = repository.updateCorporation(
        input,
        actorUserId,
        new Date().toISOString(),
      );
      logger.info('Municipal corporation authority updated', { actorUserId });
      return updated;
    },

    getRoleDashboard(user: PublicUser): RoleDashboardPayload {
      const corporation = repository.getCorporation();
      const hierarchy = repository.getHierarchySummary();

      if (user.role === 'admin') {
        const totals = repository.getGlobalTotals();
        const wardSnapshots = repository.getWardSnapshots();
        const assignedTasks = repository.listTasksForZone();
        return {
          role: user.role,
          displayRole: ROLE_LABELS[user.role],
          corporation,
          hierarchy,
          assignedWard: null,
          linkedWorker: null,
          totals,
          wardSnapshots,
          assignedTasks,
        };
      }

      if (user.role === 'operator') {
        const assignedWard = repository.getAssignedWardForUser(user.id);
        const wardSnapshots = assignedWard
          ? repository.getWardSnapshots(assignedWard.zoneLabel)
          : [];
        const ws = wardSnapshots[0];
        const assignedTasks = assignedWard
          ? repository.listTasksForZone(assignedWard.zoneLabel)
          : [];

        return {
          role: user.role,
          displayRole: ROLE_LABELS[user.role],
          corporation,
          hierarchy,
          assignedWard,
          linkedWorker: null,
          totals: {
            wards: assignedWard ? 1 : 0,
            users: 0,
            smartBins: ws?.binsTotal ?? 0,
            criticalBins: ws?.binsCritical ?? 0,
            openComplaints: ws?.complaintsOpen ?? 0,
            pendingPickups: ws?.pickupsPending ?? 0,
            acceptedPickups: ws?.pickupsAccepted ?? 0,
            completedPickups: ws?.pickupsCompleted ?? 0,
            recycledKg: 0,
          },
          wardSnapshots,
          assignedTasks,
        };
      }

      if (user.role === 'worker') {
        const linkedWorker = repository.getLinkedWorkerForUser(user.id);
        const assignedTasks = linkedWorker
          ? repository.listTasksForWorker(linkedWorker.workerId)
          : [];

        return {
          role: user.role,
          displayRole: ROLE_LABELS[user.role],
          corporation,
          hierarchy,
          assignedWard: null,
          linkedWorker,
          totals: {
            wards: 0,
            users: 0,
            smartBins: 0,
            criticalBins: 0,
            openComplaints: 0,
            pendingPickups: assignedTasks.filter((t) => t.status === 'pending').length,
            acceptedPickups: assignedTasks.filter((t) => t.status === 'accepted').length,
            completedPickups: assignedTasks.filter((t) => t.status === 'completed').length,
            recycledKg: 0,
          },
          wardSnapshots: [],
          assignedTasks,
        };
      }

      // Citizen dashboard
      return {
        role: user.role,
        displayRole: ROLE_LABELS[user.role],
        corporation,
        hierarchy,
        assignedWard: null,
        linkedWorker: null,
        totals: {
          wards: 0,
          users: 0,
          smartBins: 0,
          criticalBins: 0,
          openComplaints: 0,
          pendingPickups: 0,
          acceptedPickups: 0,
          completedPickups: 0,
          recycledKg: 0,
        },
        wardSnapshots: [],
        myComplaintsCount: repository.countCitizenComplaints(user.id),
      };
    },

    getAssignmentsDirectory() {
      return {
        wards: repository.listWards(),
        officers: repository.listWardOfficers(),
        workerAccounts: repository.listWorkerAccountLinks(),
        workers: repository.listAvailableWorkers(),
      };
    },

    getAssignableWorkers(user: PublicUser) {
      if (user.role === 'admin') {
        return { workers: repository.listAvailableWorkers() };
      }
      if (user.role === 'operator') {
        const assigned = repository.getAssignedWardForUser(user.id);
        if (!assigned) {
          throw new ForbiddenError('No ward has been assigned to your Ward Officer account yet');
        }
        return { workers: repository.listAvailableWorkers(assigned.zoneLabel) };
      }
      throw new ForbiddenError('Only Municipal Admin or Ward Officer can view assignable collection staff');
    },

    assignWardOfficer(userId: number, wardId: number, actorUserId: number) {
      const user = repository.findUserRoleById(userId);
      if (!user) {
        throw new NotFoundError('User account not found');
      }
      if (user.role !== 'operator') {
        throw new BadRequestError('Only Ward Officer (operator) accounts can be assigned to a ward');
      }
      const ward = repository.findWardById(wardId);
      if (!ward) {
        throw new NotFoundError('Selected ward was not found');
      }
      repository.assignWardToOfficer(userId, wardId, ward.zoneLabel, actorUserId);
      logger.info('Ward officer assigned to ward', { userId, wardId, actorUserId });
      return this.getAssignmentsDirectory();
    },

    linkWorkerAccount(userId: number, workerId: number, actorUserId: number) {
      const user = repository.findUserRoleById(userId);
      if (!user) {
        throw new NotFoundError('User account not found');
      }
      if (user.role !== 'worker') {
        throw new BadRequestError('Only Collection Staff (worker) accounts can be linked to a worker profile');
      }
      if (!repository.workerExists(workerId)) {
        throw new BadRequestError('Selected worker profile does not exist or is inactive');
      }
      repository.linkUserToWorker(userId, workerId);
      logger.info('Worker account linked', { userId, workerId, actorUserId });
      return this.getAssignmentsDirectory();
    },

    getWardOperations(user: PublicUser, requestedWardId?: number) {
      if (user.role === 'operator') {
        const assigned = repository.getAssignedWardForUser(user.id);
        if (!assigned) {
          throw new ForbiddenError('No ward has been assigned to your Ward Officer account yet');
        }
        if (requestedWardId !== undefined && requestedWardId !== assigned.wardId) {
          throw new ForbiddenError('Ward Officers can only access operations for their assigned ward');
        }
        return {
          ward: assigned,
          snapshot: repository.getWardSnapshots(assigned.zoneLabel)[0] ?? null,
          bins: repository.listBinsForZone(assigned.zoneLabel),
          complaints: repository.listComplaintsForZone(assigned.zoneLabel),
          tasks: repository.listTasksForZone(assigned.zoneLabel),
          workers: repository.listAvailableWorkers(),
        };
      }

      if (user.role !== 'admin') {
        throw new ForbiddenError('Only Municipal Admin or Ward Officer can view ward operations');
      }

      const ward = requestedWardId ? repository.findWardById(requestedWardId) : null;
      if (requestedWardId && !ward) {
        throw new NotFoundError('Ward not found');
      }

      if (ward) {
        return {
          ward: {
            wardId: ward.id,
            wardCode: ward.wardCode,
            wardName: ward.wardName,
            zoneLabel: ward.zoneLabel,
          },
          snapshot: repository.getWardSnapshots(ward.zoneLabel)[0] ?? null,
          bins: repository.listBinsForZone(ward.zoneLabel),
          complaints: repository.listComplaintsForZone(ward.zoneLabel),
          tasks: repository.listTasksForZone(ward.zoneLabel),
          workers: repository.listAvailableWorkers(),
        };
      }

      return {
        ward: null,
        snapshot: null,
        snapshots: repository.getWardSnapshots(),
        tasks: repository.listTasksForZone(),
        workers: repository.listAvailableWorkers(),
      };
    },

    getMyTasks(user: PublicUser) {
      if (user.role === 'admin') {
        return { tasks: repository.listTasksForZone(), linkedWorker: null };
      }
      if (user.role === 'operator') {
        const assigned = repository.getAssignedWardForUser(user.id);
        return {
          tasks: assigned ? repository.listTasksForZone(assigned.zoneLabel) : [],
          linkedWorker: null,
        };
      }
      if (user.role === 'worker') {
        const linked = repository.getLinkedWorkerForUser(user.id);
        return {
          tasks: linked ? repository.listTasksForWorker(linked.workerId) : [],
          linkedWorker: linked,
        };
      }
      throw new ForbiddenError('Citizens do not have assigned collection tasks');
    },

    assignTask(user: PublicUser, pickupId: number, workerId: number) {
      const task = repository.findTaskById(pickupId);
      if (!task) {
        throw new NotFoundError('Pickup request not found');
      }
      if (task.status === 'completed' || task.status === 'cancelled') {
        throw new ConflictError(`Cannot assign a worker to a ${task.status} pickup request`);
      }

      if (user.role === 'operator') {
        const assigned = repository.getAssignedWardForUser(user.id);
        if (!assigned || assigned.zoneLabel !== task.zone) {
          throw new ForbiddenError('Ward Officers can only assign pickups inside their assigned ward');
        }
      } else if (user.role !== 'admin') {
        throw new ForbiddenError('Only Municipal Admin or Ward Officer can assign pickup tasks');
      }

      if (!repository.workerExists(workerId)) {
        throw new BadRequestError('Selected collection worker was not found or is inactive');
      }

      const updated = repository.assignTaskToWorker(pickupId, workerId, new Date().toISOString());
      logger.info('Pickup task assigned via corporation module', {
        pickupId,
        workerId,
        actorUserId: user.id,
      });
      return updated;
    },

    updateTaskStatus(
      user: PublicUser,
      pickupId: number,
      nextStatus: Extract<PickupStatus, 'accepted' | 'completed' | 'cancelled'>,
    ) {
      const task = repository.findTaskById(pickupId);
      if (!task) {
        throw new NotFoundError('Pickup request not found');
      }
      if (task.status === 'completed' && nextStatus !== 'completed') {
        throw new ConflictError('Completed pickup requests cannot be reopened');
      }

      if (user.role === 'worker') {
        const linked = repository.getLinkedWorkerForUser(user.id);
        if (!linked || task.assignedWorkerId !== linked.workerId) {
          throw new ForbiddenError('Collection Staff can only update pickup requests assigned to them');
        }
      } else if (user.role === 'operator') {
        const assigned = repository.getAssignedWardForUser(user.id);
        if (!assigned || assigned.zoneLabel !== task.zone) {
          throw new ForbiddenError('Ward Officers can only update pickup requests inside their assigned ward');
        }
      } else if (user.role !== 'admin') {
        throw new ForbiddenError('Insufficient permission to update pickup status');
      }

      const updated = repository.updateTaskStatus(
        pickupId,
        nextStatus,
        new Date().toISOString(),
      );
      logger.info('Pickup task status updated', {
        pickupId,
        status: nextStatus,
        actorUserId: user.id,
      });
      return updated;
    },
  };
}

export type CorporationService = ReturnType<typeof createCorporationService>;
