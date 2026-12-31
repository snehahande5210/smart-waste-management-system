import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import type { RecordNotificationInput } from '../notifications/types.js';
import { buildRouteDetail } from './repository.js';
import type { DispatchRepository } from './repository.js';
import type {
  AddStopInput,
  CreateRouteInput,
  DispatchRouteDetail,
  DispatchRouteRecord,
  DispatchRouteStatus,
  DispatchSummary,
  ListRoutesQuery,
  UpdateRouteInput,
} from './types.js';

export interface DispatchServiceOptions {
  repository: DispatchRepository;
  logger: Logger;
  notify?: (input: RecordNotificationInput) => void;
}

function buildRouteCode(existingCount: number): string {
  const serial = String(4400 + existingCount + 1);
  return `RT-W4-${serial}`;
}

export function createDispatchService(options: DispatchServiceOptions) {
  const { repository, logger } = options;
  const notify = options.notify ?? (() => undefined);

  function detailFor(route: DispatchRouteRecord): DispatchRouteDetail {
    return buildRouteDetail(route, repository.listStops(route.id));
  }

  function resolveStopTargets(
    binIds: readonly number[],
    householdIds: readonly number[],
  ): Array<{ stopType: 'Smart Bin' | 'Household'; binId: number | null; householdId: number | null; location: string }> {
    const stops: Array<{
      stopType: 'Smart Bin' | 'Household';
      binId: number | null;
      householdId: number | null;
      location: string;
    }> = [];

    for (const binId of binIds) {
      const target = repository.findBinTarget(binId);
      if (!target) {
        throw new BadRequestError(`Smart bin id ${binId} was not found`);
      }
      stops.push({ stopType: 'Smart Bin', binId: target.id, householdId: null, location: target.location });
    }

    for (const householdId of householdIds) {
      const target = repository.findHouseholdTarget(householdId);
      if (!target) {
        throw new BadRequestError(`Household id ${householdId} was not found`);
      }
      stops.push({
        stopType: 'Household',
        binId: null,
        householdId: target.id,
        location: target.location,
      });
    }

    return stops;
  }

  return {
    listRoutes(query: ListRoutesQuery): { routes: DispatchRouteRecord[]; summary: DispatchSummary } {
      return { routes: repository.listRoutes(query), summary: repository.getSummary() };
    },

    getSummary(): DispatchSummary {
      return repository.getSummary();
    },

    getRouteDetail(routeId: number): DispatchRouteDetail {
      const route = repository.findRawRouteById(routeId);
      if (!route) {
        throw new NotFoundError('Dispatch route not found');
      }
      return detailFor({
        id: route.id,
        routeCode: route.route_code,
        zone: route.zone,
        vehicleCode: route.vehicle_code,
        driverName: route.driver_name,
        workerId: route.worker_id,
        workerName: route.worker_name,
        status: route.status,
        stopsCount: route.stops_count,
        completedStops: route.completed_stops,
        scheduledDate: route.scheduled_date,
        startedAt: route.started_at,
        completedAt: route.completed_at,
        createdAt: route.created_at,
        updatedAt: route.updated_at,
      });
    },

    createRoute(input: CreateRouteInput, actorUserId: number): DispatchRouteDetail {
      if (input.routeCode && repository.routeCodeExists(input.routeCode)) {
        throw new ConflictError(`Dispatch route "${input.routeCode}" already exists`);
      }
      if (input.workerId !== null && !repository.findWorkerById(input.workerId)) {
        throw new BadRequestError('Assigned collection worker was not found');
      }

      const stops = resolveStopTargets(input.binIds, input.householdIds);
      const routeCode =
        input.routeCode ?? buildRouteCode(repository.countRoutesWithPrefix('RT-W4-'));

      const timestamp = new Date().toISOString();
      const route = repository.createRoute({
        routeCode,
        zone: input.zone,
        vehicleCode: input.vehicleCode,
        driverName: input.driverName,
        workerId: input.workerId,
        scheduledDate: input.scheduledDate,
        stops,
        createdByUserId: actorUserId,
        timestamp,
      });

      logger.info('Dispatch route created', {
        routeId: route.id,
        routeCode: route.routeCode,
        stops: route.stopsCount,
        actorUserId,
      });

      notify({
        module: 'dispatch',
        type: 'ROUTE_SCHEDULED',
        severity: 'low',
        title: `Dispatch route ${route.routeCode} scheduled`,
        message: `Route ${route.routeCode} for ${route.zone} (${route.vehicleCode}) was scheduled with ${route.stopsCount} stop(s).`,
        audience: 'staff',
      });

      return detailFor(route);
    },

    updateRoute(routeId: number, patch: UpdateRouteInput, actorUserId: number): DispatchRouteDetail {
      const existing = repository.findRawRouteById(routeId);
      if (!existing) {
        throw new NotFoundError('Dispatch route not found');
      }
      if (existing.status === 'Completed' || existing.status === 'Cancelled') {
        throw new ConflictError(`Cannot update a ${existing.status} dispatch route`);
      }
      if (patch.workerId !== undefined && patch.workerId !== null) {
        if (!repository.findWorkerById(patch.workerId)) {
          throw new BadRequestError('Assigned collection worker was not found');
        }
      }

      const updated = repository.updateRoute(
        { id: routeId, ...patch },
        new Date().toISOString(),
      );
      logger.info('Dispatch route updated', { routeId, actorUserId });
      return detailFor(updated);
    },

    startRoute(routeId: number, actorUserId: number): DispatchRouteDetail {
      const existing = repository.findRawRouteById(routeId);
      if (!existing) {
        throw new NotFoundError('Dispatch route not found');
      }
      if (existing.status !== 'Scheduled') {
        throw new ConflictError(`Only Scheduled routes can start (current status: ${existing.status})`);
      }
      const timestamp = new Date().toISOString();
      const updated = repository.setStatus(routeId, 'En Route', timestamp, {
        startedAt: timestamp,
      });
      logger.info('Dispatch route started', { routeId, actorUserId });
      return detailFor(updated);
    },

    completeRoute(routeId: number, actorUserId: number): DispatchRouteDetail {
      const existing = repository.findRawRouteById(routeId);
      if (!existing) {
        throw new NotFoundError('Dispatch route not found');
      }
      if (existing.status !== 'En Route') {
        throw new ConflictError(`Only En Route routes can be completed (current status: ${existing.status})`);
      }

      const timestamp = new Date().toISOString();
      const updated = repository.setStatus(routeId, 'Completed', timestamp, {
        completedAt: timestamp,
      });

      notify({
        module: 'dispatch',
        type: 'ROUTE_COMPLETED',
        severity: 'low',
        title: `Dispatch route ${updated.routeCode} completed`,
        message: `Route ${updated.routeCode} finished ${updated.completedStops}/${updated.stopsCount} stops in ${updated.zone}.`,
        audience: 'staff',
      });

      logger.info('Dispatch route completed', { routeId, actorUserId });
      return detailFor(updated);
    },

    cancelRoute(routeId: number, actorUserId: number): DispatchRouteDetail {
      const existing = repository.findRawRouteById(routeId);
      if (!existing) {
        throw new NotFoundError('Dispatch route not found');
      }
      if (existing.status === 'Completed' || existing.status === 'Cancelled') {
        throw new ConflictError(`Route is already ${existing.status}`);
      }
      const updated = repository.setStatus(routeId, 'Cancelled', new Date().toISOString());
      logger.info('Dispatch route cancelled', { routeId, actorUserId });
      return detailFor(updated);
    },

    deleteRoute(routeId: number, actorUserId: number): void {
      const existing = repository.findRawRouteById(routeId);
      if (!existing) {
        throw new NotFoundError('Dispatch route not found');
      }
      if (existing.status === 'En Route') {
        throw new ConflictError('Cancel the route before deleting an in-progress dispatch');
      }
      repository.deleteRoute(routeId);
      logger.info('Dispatch route deleted', { routeId, actorUserId });
    },

    addStop(routeId: number, input: AddStopInput, actorUserId: number): DispatchRouteDetail {
      const existing = repository.findRawRouteById(routeId);
      if (!existing) {
        throw new NotFoundError('Dispatch route not found');
      }
      if (existing.status === 'Completed' || existing.status === 'Cancelled') {
        throw new ConflictError(`Cannot add stops to a ${existing.status} route`);
      }
      if (existing.stops_count >= 50) {
        throw new BadRequestError('A dispatch route cannot exceed 50 stops');
      }

      const target = input.binId
        ? repository.findBinTarget(input.binId)
        : input.householdId
          ? repository.findHouseholdTarget(input.householdId)
          : null;
      if (!target) {
        throw new BadRequestError('Referenced bin or household was not found');
      }

      repository.addStop({
        routeId,
        sequenceNo: repository.nextStopSequence(routeId),
        stopType: input.binId ? 'Smart Bin' : 'Household',
        binId: input.binId,
        householdId: input.householdId,
        location: target.location,
        timestamp: new Date().toISOString(),
      });

      logger.info('Dispatch stop added', { routeId, actorUserId });

      const refreshed = repository.findRawRouteById(routeId);
      if (!refreshed) {
        throw new NotFoundError('Dispatch route not found after stop addition');
      }
      return this.getRouteDetail(routeId);
    },

    settleStop(
      routeId: number,
      stopId: number,
      status: 'Completed' | 'Skipped',
      actorUserId: number,
    ): DispatchRouteDetail {
      const route = repository.findRawRouteById(routeId);
      if (!route) {
        throw new NotFoundError('Dispatch route not found');
      }
      const stop = repository.findRawStopById(stopId);
      if (!stop || stop.route_id !== routeId) {
        throw new NotFoundError('Dispatch stop not found on this route');
      }
      if (stop.status !== 'Pending') {
        throw new ConflictError(`Stop is already ${stop.status}`);
      }
      if (route.status !== 'En Route' && status === 'Completed') {
        throw new ConflictError('Start the route before completing stops');
      }

      const updated = repository.settleStop({
        stopId,
        routeId,
        status,
        completedByUserId: actorUserId,
        timestamp: new Date().toISOString(),
      });

      if (updated.status === 'Completed' && route.status !== 'Completed') {
        notify({
          module: 'dispatch',
          type: 'ROUTE_COMPLETED',
          severity: 'low',
          title: `Dispatch route ${updated.routeCode} completed`,
          message: `Route ${updated.routeCode} finished ${updated.completedStops}/${updated.stopsCount} stops in ${updated.zone}.`,
          audience: 'staff',
        });
      }

      logger.info('Dispatch stop settled', { routeId, stopId, status, actorUserId });
      return detailFor(updated);
    },
  };
}

export type DispatchService = ReturnType<typeof createDispatchService>;
