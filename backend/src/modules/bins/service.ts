import crypto from 'node:crypto';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import type { RecordNotificationInput } from '../notifications/types.js';
import type { BinsRepository } from './repository.js';
import type {
  BinAlertRecord,
  BinAlertStatus,
  BinsSummary,
  BinStatus,
  CreateBinInput,
  IngestTelemetryInput,
  ListBinsQuery,
  SmartBinDetail,
  SmartBinRecord,
  TelemetrySource,
  UpdateBinInput,
} from './types.js';

function hashKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateSensorKey(): string {
  return `swb_${crypto.randomBytes(18).toString('hex')}`;
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

export function deriveBinStatus(
  currentStatus: BinStatus,
  fillPercent: number,
  online: boolean,
): BinStatus {
  if (currentStatus === 'Maintenance') {
    return 'Maintenance';
  }
  if (!online) {
    return 'Offline';
  }
  if (fillPercent >= 85) {
    return 'Critical';
  }
  if (fillPercent >= 65) {
    return 'Attention';
  }
  return 'Normal';
}

export function createBinsService(options: {
  repository: BinsRepository;
  logger: Logger;
  notify?: (input: RecordNotificationInput) => void;
}) {
  const { repository, logger } = options;
  const notify = options.notify ?? (() => undefined);

  function raiseAlert(params: {
    binId: number;
    alertType:
      | 'OVERFLOW_CRITICAL'
      | 'FILL_ATTENTION'
      | 'LOW_BATTERY'
      | 'HIGH_TEMP'
      | 'SENSOR_OFFLINE';
    severity: 'high' | 'medium' | 'low';
    message: string;
    createdAt: string;
  }): void {
    repository.createAlert(params);
    if (params.severity === 'high') {
      notify({
        module: 'bins',
        type: params.alertType,
        severity: 'high',
        title: 'High-severity smart bin alert',
        message: params.message,
        audience: 'staff',
      });
    }
  }

  function syncAlertsForReading(params: {
    binId: number;
    binCode: string;
    fillPercent: number;
    batteryPercent: number;
    temperatureC: number | null;
    online: boolean;
    timestamp: string;
  }): void {
    const { binId, binCode, fillPercent, batteryPercent, temperatureC, online, timestamp } = params;

    if (fillPercent >= 85) {
      repository.resolveAlertsByType(binId, ['FILL_ATTENTION'], timestamp);
      if (!repository.hasOpenOrAcknowledgedAlert(binId, 'OVERFLOW_CRITICAL')) {
        raiseAlert({
          binId,
          alertType: 'OVERFLOW_CRITICAL',
          severity: 'high',
          message: `Bin ${binCode} is at ${fillPercent}% capacity and requires urgent collection.`,
          createdAt: timestamp,
        });
      }
    } else if (fillPercent >= 65) {
      repository.resolveAlertsByType(binId, ['OVERFLOW_CRITICAL'], timestamp);
      if (!repository.hasOpenOrAcknowledgedAlert(binId, 'FILL_ATTENTION')) {
        raiseAlert({
          binId,
          alertType: 'FILL_ATTENTION',
          severity: 'medium',
          message: `Bin ${binCode} reached ${fillPercent}% fill level.`,
          createdAt: timestamp,
        });
      }
    } else {
      repository.resolveAlertsByType(binId, ['OVERFLOW_CRITICAL', 'FILL_ATTENTION'], timestamp);
    }

    if (batteryPercent <= 20) {
      if (!repository.hasOpenOrAcknowledgedAlert(binId, 'LOW_BATTERY')) {
        raiseAlert({
          binId,
          alertType: 'LOW_BATTERY',
          severity: batteryPercent <= 10 ? 'high' : 'medium',
          message: `Bin ${binCode} battery is low (${batteryPercent}%).`,
          createdAt: timestamp,
        });
      }
    } else {
      repository.resolveAlertsByType(binId, ['LOW_BATTERY'], timestamp);
    }

    if (temperatureC !== null && temperatureC >= 45) {
      if (!repository.hasOpenOrAcknowledgedAlert(binId, 'HIGH_TEMP')) {
        raiseAlert({
          binId,
          alertType: 'HIGH_TEMP',
          severity: 'high',
          message: `Bin ${binCode} reported elevated internal temperature (${temperatureC}°C).`,
          createdAt: timestamp,
        });
      }
    } else {
      repository.resolveAlertsByType(binId, ['HIGH_TEMP'], timestamp);
    }

    if (!online) {
      if (!repository.hasOpenOrAcknowledgedAlert(binId, 'SENSOR_OFFLINE')) {
        raiseAlert({
          binId,
          alertType: 'SENSOR_OFFLINE',
          severity: 'medium',
          message: `Bin ${binCode} reported offline sensor state.`,
          createdAt: timestamp,
        });
      }
    } else {
      repository.resolveAlertsByType(binId, ['SENSOR_OFFLINE'], timestamp);
    }
  }

  return {
    listBins(query: ListBinsQuery): { bins: SmartBinRecord[]; summary: BinsSummary } {
      return {
        bins: repository.listBins(query),
        summary: repository.getSummary(),
      };
    },

    getSummary(): BinsSummary {
      return repository.getSummary();
    },

    getBinDetail(binId: number): SmartBinDetail {
      const bin = repository.findPublicById(binId);
      if (!bin) {
        throw new NotFoundError('Smart bin not found');
      }
      return {
        ...bin,
        telemetryHistory: repository.listTelemetryForBin(binId, 30),
        alerts: repository.listAlerts({ binId }),
      };
    },

    createBin(
      input: CreateBinInput,
      createdByUserId: number,
    ): { bin: SmartBinRecord; sensorKey: string } {
      const sensorKey = generateSensorKey();
      try {
        const bin = repository.createBin(input, hashKey(sensorKey), createdByUserId);
        logger.info('Smart bin registered', {
          binId: bin.id,
          binCode: bin.binCode,
          zone: bin.zone,
          createdByUserId,
        });
        return { bin, sensorKey };
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          throw new ConflictError(`Smart bin "${input.binCode}" already exists`);
        }
        throw err;
      }
    },

    updateBin(binId: number, patch: UpdateBinInput, actorUserId: number): SmartBinRecord {
      const existing = repository.findRawById(binId);
      if (!existing) {
        throw new NotFoundError('Smart bin not found');
      }

      let nextStatus: BinStatus | undefined;
      if (patch.maintenanceMode === true) {
        nextStatus = 'Maintenance';
      } else if (patch.maintenanceMode === false && existing.status === 'Maintenance') {
        nextStatus = deriveBinStatus('Normal', existing.fill_percent, true);
      }

      const updated = repository.updateBin(binId, patch, nextStatus, new Date().toISOString());
      logger.info('Smart bin updated', {
        binId: updated.id,
        binCode: updated.binCode,
        status: updated.status,
        actorUserId,
      });
      return updated;
    },

    rotateSensorKey(binId: number, actorUserId: number): { binCode: string; sensorKey: string } {
      const existing = repository.findRawById(binId);
      if (!existing) {
        throw new NotFoundError('Smart bin not found');
      }
      const sensorKey = generateSensorKey();
      repository.updateSensorKeyHash(binId, hashKey(sensorKey), new Date().toISOString());
      logger.info('Smart bin sensor key rotated', {
        binId,
        binCode: existing.bin_code,
        actorUserId,
      });
      return { binCode: existing.bin_code, sensorKey };
    },

    deleteBin(binId: number, actorUserId: number): void {
      const existing = repository.findRawById(binId);
      if (!existing) {
        throw new NotFoundError('Smart bin not found');
      }
      repository.deleteBin(binId);
      logger.info('Smart bin deleted', { binId, binCode: existing.bin_code, actorUserId });
    },

    verifySensorKey(binId: number, providedKey: string): void {
      const raw = repository.findRawById(binId);
      if (!raw) {
        throw new NotFoundError('Smart bin not found');
      }
      if (!safeEqualStrings(raw.sensor_key_hash, hashKey(providedKey.trim()))) {
        throw new ForbiddenError('Invalid X-Sensor-Key for this smart bin');
      }
    },

    ingestTelemetry(
      binId: number,
      input: IngestTelemetryInput,
      source: TelemetrySource,
      recordedByUserId: number | null,
    ): SmartBinDetail {
      const existing = repository.findRawById(binId);
      if (!existing) {
        throw new NotFoundError('Smart bin not found');
      }

      const nowIso = new Date().toISOString();
      const nextStatus = deriveBinStatus(existing.status, input.fillPercent, input.online);

      repository.recordTelemetry({
        binId,
        fillPercent: input.fillPercent,
        batteryPercent: input.batteryPercent,
        temperatureC: input.temperatureC,
        status: nextStatus,
        source,
        recordedByUserId,
        timestamp: nowIso,
        emptied: false,
      });

      syncAlertsForReading({
        binId,
        binCode: existing.bin_code,
        fillPercent: input.fillPercent,
        batteryPercent: input.batteryPercent,
        temperatureC: input.temperatureC,
        online: input.online,
        timestamp: nowIso,
      });

      return this.getBinDetail(binId);
    },

    markBinEmptied(binId: number, recordedByUserId: number): SmartBinDetail {
      const existing = repository.findRawById(binId);
      if (!existing) {
        throw new NotFoundError('Smart bin not found');
      }

      const nowIso = new Date().toISOString();
      const nextStatus = existing.status === 'Maintenance' ? 'Maintenance' : 'Normal';

      repository.recordTelemetry({
        binId,
        fillPercent: 0,
        batteryPercent: existing.battery_percent,
        temperatureC: existing.temperature_c,
        status: nextStatus,
        source: 'emptied',
        recordedByUserId,
        timestamp: nowIso,
        emptied: true,
      });

      repository.resolveAlertsByType(
        binId,
        ['OVERFLOW_CRITICAL', 'FILL_ATTENTION'],
        nowIso,
      );

      logger.info('Smart bin marked emptied', {
        binId,
        binCode: existing.bin_code,
        recordedByUserId,
      });

      return this.getBinDetail(binId);
    },

    listAlerts(filters?: { status?: BinAlertStatus; binId?: number }): BinAlertRecord[] {
      return repository.listAlerts(filters);
    },

    acknowledgeAlert(alertId: number, userId: number): BinAlertRecord {
      const existing = repository.findAlertById(alertId);
      if (!existing) {
        throw new NotFoundError('Bin alert not found');
      }
      if (existing.status === 'resolved') {
        throw new ConflictError('Alert is already resolved');
      }
      return repository.acknowledgeAlert(alertId, userId, new Date().toISOString());
    },

    resolveAlert(alertId: number): BinAlertRecord {
      const existing = repository.findAlertById(alertId);
      if (!existing) {
        throw new NotFoundError('Bin alert not found');
      }
      return repository.resolveAlert(alertId, new Date().toISOString());
    },
  };
}

export type BinsService = ReturnType<typeof createBinsService>;
