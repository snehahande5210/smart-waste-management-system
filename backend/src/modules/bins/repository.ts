import crypto from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  BinAlertRecord,
  BinAlertSeverity,
  BinAlertStatus,
  BinAlertType,
  BinsSummary,
  BinStatus,
  BinStream,
  BinTelemetryRecord,
  CreateBinInput,
  ListBinsQuery,
  SmartBinRecord,
  TelemetrySource,
  UpdateBinInput,
} from './types.js';

interface SmartBinRow {
  id: number;
  bin_code: string;
  location: string;
  zone: string;
  stream: BinStream;
  capacity_liters: number;
  latitude: number | null;
  longitude: number | null;
  status: BinStatus;
  fill_percent: number;
  battery_percent: number;
  temperature_c: number | null;
  sensor_key_hash: string;
  last_telemetry_at: string | null;
  last_emptied_at: string | null;
  open_alerts_count: number;
  created_at: string;
  updated_at: string;
}

interface TelemetryRow {
  id: number;
  bin_id: number;
  fill_percent: number;
  battery_percent: number;
  temperature_c: number | null;
  source: TelemetrySource;
  recorded_by_name: string | null;
  recorded_at: string;
}

interface AlertRow {
  id: number;
  bin_id: number;
  bin_code: string;
  location: string;
  zone: string;
  alert_type: BinAlertType;
  severity: BinAlertSeverity;
  message: string;
  status: BinAlertStatus;
  acknowledged_by_name: string | null;
  acknowledged_at: string | null;
  resolved_at: string | null;
  created_at: string;
}

function mapBin(row: SmartBinRow): SmartBinRecord {
  return {
    id: row.id,
    binCode: row.bin_code,
    location: row.location,
    zone: row.zone,
    stream: row.stream,
    capacityLiters: row.capacity_liters,
    latitude: row.latitude,
    longitude: row.longitude,
    status: row.status,
    fillPercent: row.fill_percent,
    batteryPercent: row.battery_percent,
    temperatureC: row.temperature_c,
    lastTelemetryAt: row.last_telemetry_at,
    lastEmptiedAt: row.last_emptied_at,
    openAlertsCount: row.open_alerts_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTelemetry(row: TelemetryRow): BinTelemetryRecord {
  return {
    id: row.id,
    binId: row.bin_id,
    fillPercent: row.fill_percent,
    batteryPercent: row.battery_percent,
    temperatureC: row.temperature_c,
    source: row.source,
    recordedByName: row.recorded_by_name,
    recordedAt: row.recorded_at,
  };
}

function mapAlert(row: AlertRow): BinAlertRecord {
  return {
    id: row.id,
    binId: row.bin_id,
    binCode: row.bin_code,
    location: row.location,
    zone: row.zone,
    alertType: row.alert_type,
    severity: row.severity,
    message: row.message,
    status: row.status,
    acknowledgedByName: row.acknowledged_by_name,
    acknowledgedAt: row.acknowledged_at,
    resolvedAt: row.resolved_at,
    createdAt: row.created_at,
  };
}

const BIN_SELECT_SQL = `
  SELECT
    b.id,
    b.bin_code,
    b.location,
    b.zone,
    b.stream,
    b.capacity_liters,
    b.latitude,
    b.longitude,
    b.status,
    b.fill_percent,
    b.battery_percent,
    b.temperature_c,
    b.sensor_key_hash,
    b.last_telemetry_at,
    b.last_emptied_at,
    b.created_at,
    b.updated_at,
    (
      SELECT COUNT(*)
      FROM bin_alerts a
      WHERE a.bin_id = b.id AND a.status = 'open'
    ) AS open_alerts_count
  FROM smart_bins b
`;

const ALERT_SELECT_SQL = `
  SELECT
    a.id,
    a.bin_id,
    b.bin_code,
    b.location,
    b.zone,
    a.alert_type,
    a.severity,
    a.message,
    a.status,
    u.full_name AS acknowledged_by_name,
    a.acknowledged_at,
    a.resolved_at,
    a.created_at
  FROM bin_alerts a
  INNER JOIN smart_bins b ON b.id = a.bin_id
  LEFT JOIN users u ON u.id = a.acknowledged_by_user_id
`;

const INITIAL_BINS = [
  {
    binCode: 'W4-BN-001',
    location: 'Main Market Gate',
    zone: 'Zone A',
    stream: 'Mixed' as BinStream,
    capacityLiters: 360,
    latitude: 19.5778,
    longitude: 74.2082,
    fillPercent: 92,
    batteryPercent: 78,
    temperatureC: 31,
    minutesAgo: 2,
    status: 'Critical' as BinStatus,
  },
  {
    binCode: 'W4-BN-004',
    location: 'Shivaji Chowk Bus Stop',
    zone: 'Zone A',
    stream: 'Dry' as BinStream,
    capacityLiters: 240,
    latitude: 19.5764,
    longitude: 74.2071,
    fillPercent: 76,
    batteryPercent: 64,
    temperatureC: 29,
    minutesAgo: 4,
    status: 'Attention' as BinStatus,
  },
  {
    binCode: 'W4-BN-007',
    location: 'Pravara Colony Park',
    zone: 'Zone B',
    stream: 'Wet' as BinStream,
    capacityLiters: 240,
    latitude: 19.5789,
    longitude: 74.2098,
    fillPercent: 48,
    batteryPercent: 91,
    temperatureC: 27,
    minutesAgo: 1,
    status: 'Normal' as BinStatus,
  },
  {
    binCode: 'W4-BN-011',
    location: 'Municipal School Road',
    zone: 'Zone B',
    stream: 'Recyclable' as BinStream,
    capacityLiters: 240,
    latitude: 19.5752,
    longitude: 74.2091,
    fillPercent: 84,
    batteryPercent: 52,
    temperatureC: 28,
    minutesAgo: 3,
    status: 'Attention' as BinStatus,
  },
  {
    binCode: 'W4-BN-015',
    location: 'Ganesh Nagar Cross',
    zone: 'Zone C',
    stream: 'Wet' as BinStream,
    capacityLiters: 180,
    latitude: 19.5741,
    longitude: 74.2058,
    fillPercent: 34,
    batteryPercent: 88,
    temperatureC: 26,
    minutesAgo: 5,
    status: 'Normal' as BinStatus,
  },
  {
    binCode: 'W4-BN-018',
    location: 'Depot Lane Corner',
    zone: 'Zone C',
    stream: 'Mixed' as BinStream,
    capacityLiters: 360,
    latitude: 19.5797,
    longitude: 74.2049,
    fillPercent: 61,
    batteryPercent: 14,
    temperatureC: 30,
    minutesAgo: 42,
    status: 'Offline' as BinStatus,
  },
] as const;

export function createBinsRepository(db: DatabaseSync) {
  function seedInitialBins(): void {
    const countRow = db.prepare('SELECT COUNT(*) AS count FROM smart_bins').get() as {
      count: number;
    };
    if (countRow.count > 0) {
      return;
    }

    const insertBin = db.prepare(`
      INSERT INTO smart_bins
        (bin_code, location, zone, stream, capacity_liters, latitude, longitude, status, fill_percent, battery_percent, temperature_c, sensor_key_hash, last_telemetry_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertTelemetry = db.prepare(`
      INSERT INTO bin_telemetry_logs
        (bin_id, fill_percent, battery_percent, temperature_c, source, recorded_at)
      VALUES (?, ?, ?, ?, 'device', ?)
    `);
    const insertAlert = db.prepare(`
      INSERT INTO bin_alerts (bin_id, alert_type, severity, message, status, created_at)
      VALUES (?, ?, ?, ?, 'open', ?)
    `);

    const now = Date.now();
    db.exec('BEGIN;');
    try {
      for (const b of INITIAL_BINS) {
        const sensorHash = crypto
          .createHash('sha256')
          .update(crypto.randomBytes(24).toString('hex'))
          .digest('hex');
        const ts = new Date(now - b.minutesAgo * 60_000).toISOString();

        const res = insertBin.run(
          b.binCode,
          b.location,
          b.zone,
          b.stream,
          b.capacityLiters,
          b.latitude,
          b.longitude,
          b.status,
          b.fillPercent,
          b.batteryPercent,
          b.temperatureC,
          sensorHash,
          ts,
        );
        const binId = Number(res.lastInsertRowid);
        insertTelemetry.run(binId, b.fillPercent, b.batteryPercent, b.temperatureC, ts);

        if (b.fillPercent >= 85) {
          insertAlert.run(
            binId,
            'OVERFLOW_CRITICAL',
            'high',
            `Bin ${b.binCode} is at ${b.fillPercent}% capacity and requires urgent collection.`,
            ts,
          );
        } else if (b.fillPercent >= 65) {
          insertAlert.run(
            binId,
            'FILL_ATTENTION',
            'medium',
            `Bin ${b.binCode} reached ${b.fillPercent}% fill level.`,
            ts,
          );
        }
        if (b.batteryPercent <= 20) {
          insertAlert.run(
            binId,
            'LOW_BATTERY',
            b.batteryPercent <= 10 ? 'high' : 'medium',
            `Bin ${b.binCode} battery is low (${b.batteryPercent}%).`,
            ts,
          );
        }
        if (b.status === 'Offline') {
          insertAlert.run(
            binId,
            'SENSOR_OFFLINE',
            'medium',
            `Bin ${b.binCode} has not reported telemetry recently.`,
            ts,
          );
        }
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  return {
    seedInitialBins,

    listBins(query: ListBinsQuery): SmartBinRecord[] {
      const where: string[] = [];
      const params: SQLInputValue[] = [];

      if (query.status) {
        where.push('b.status = ?');
        params.push(query.status);
      }
      if (query.zone) {
        where.push('b.zone = ?');
        params.push(query.zone);
      }
      if (query.stream) {
        where.push('b.stream = ?');
        params.push(query.stream);
      }
      if (query.search) {
        const pattern = `%${query.search}%`;
        where.push('(b.bin_code LIKE ? OR b.location LIKE ? OR b.zone LIKE ?)');
        params.push(pattern, pattern, pattern);
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = db
        .prepare(`
          ${BIN_SELECT_SQL}
          ${whereSql}
          ORDER BY
            CASE b.status
              WHEN 'Critical' THEN 1
              WHEN 'Attention' THEN 2
              WHEN 'Offline' THEN 3
              WHEN 'Maintenance' THEN 4
              ELSE 5
            END,
            b.fill_percent DESC,
            b.bin_code ASC
        `)
        .all(...params) as unknown as SmartBinRow[];

      return rows.map(mapBin);
    },

    getSummary(): BinsSummary {
      const statusRows = db
        .prepare('SELECT status, COUNT(*) AS count FROM smart_bins GROUP BY status')
        .all() as unknown as Array<{ status: BinStatus; count: number }>;

      const avgRow = db
        .prepare('SELECT AVG(fill_percent) AS avg_fill FROM smart_bins')
        .get() as { avg_fill: number | null };

      const alertRow = db
        .prepare("SELECT COUNT(*) AS open_alerts FROM bin_alerts WHERE status = 'open'")
        .get() as { open_alerts: number };

      const summary: BinsSummary = {
        total: 0,
        normal: 0,
        attention: 0,
        critical: 0,
        offline: 0,
        maintenance: 0,
        avgFillPercent: avgRow.avg_fill !== null ? Number(avgRow.avg_fill.toFixed(1)) : 0,
        openAlerts: alertRow.open_alerts,
      };

      for (const row of statusRows) {
        summary.total += row.count;
        if (row.status === 'Normal') summary.normal = row.count;
        if (row.status === 'Attention') summary.attention = row.count;
        if (row.status === 'Critical') summary.critical = row.count;
        if (row.status === 'Offline') summary.offline = row.count;
        if (row.status === 'Maintenance') summary.maintenance = row.count;
      }

      return summary;
    },

    findRawById(id: number): SmartBinRow | null {
      const row = db
        .prepare(`${BIN_SELECT_SQL} WHERE b.id = ?`)
        .get(id) as unknown as SmartBinRow | undefined;
      return row ?? null;
    },

    findPublicById(id: number): SmartBinRecord | null {
      const row = this.findRawById(id);
      return row ? mapBin(row) : null;
    },

    createBin(
      input: CreateBinInput,
      sensorKeyHash: string,
      createdByUserId: number | null,
    ): SmartBinRecord {
      const result = db
        .prepare(`
          INSERT INTO smart_bins
            (bin_code, location, zone, stream, capacity_liters, latitude, longitude, sensor_key_hash, created_by_user_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          input.binCode,
          input.location,
          input.zone,
          input.stream,
          input.capacityLiters,
          input.latitude,
          input.longitude,
          sensorKeyHash,
          createdByUserId,
        );

      const created = this.findPublicById(Number(result.lastInsertRowid));
      if (!created) {
        throw new Error('Failed to load created smart bin');
      }
      return created;
    },

    updateBin(
      id: number,
      patch: UpdateBinInput,
      nextStatus: BinStatus | undefined,
      timestamp: string,
    ): SmartBinRecord {
      const sets: string[] = ['updated_at = ?'];
      const params: SQLInputValue[] = [timestamp];

      if (patch.location !== undefined) {
        sets.push('location = ?');
        params.push(patch.location);
      }
      if (patch.zone !== undefined) {
        sets.push('zone = ?');
        params.push(patch.zone);
      }
      if (patch.stream !== undefined) {
        sets.push('stream = ?');
        params.push(patch.stream);
      }
      if (patch.capacityLiters !== undefined) {
        sets.push('capacity_liters = ?');
        params.push(patch.capacityLiters);
      }
      if ('latitude' in patch) {
        sets.push('latitude = ?');
        params.push(patch.latitude ?? null);
      }
      if ('longitude' in patch) {
        sets.push('longitude = ?');
        params.push(patch.longitude ?? null);
      }
      if (nextStatus !== undefined) {
        sets.push('status = ?');
        params.push(nextStatus);
      }

      params.push(id);
      db.prepare(`UPDATE smart_bins SET ${sets.join(', ')} WHERE id = ?`).run(...params);

      const updated = this.findPublicById(id);
      if (!updated) {
        throw new Error('Failed to load updated smart bin');
      }
      return updated;
    },

    updateSensorKeyHash(id: number, sensorKeyHash: string, timestamp: string): void {
      db.prepare('UPDATE smart_bins SET sensor_key_hash = ?, updated_at = ? WHERE id = ?').run(
        sensorKeyHash,
        timestamp,
        id,
      );
    },

    deleteBin(id: number): void {
      db.prepare('DELETE FROM smart_bins WHERE id = ?').run(id);
    },

    recordTelemetry(params: {
      binId: number;
      fillPercent: number;
      batteryPercent: number;
      temperatureC: number | null;
      status: BinStatus;
      source: TelemetrySource;
      recordedByUserId: number | null;
      timestamp: string;
      emptied: boolean;
    }): SmartBinRecord {
      db.exec('BEGIN;');
      try {
        if (params.emptied) {
          db.prepare(`
            UPDATE smart_bins
            SET
              fill_percent = ?,
              battery_percent = ?,
              temperature_c = ?,
              status = ?,
              last_telemetry_at = ?,
              last_emptied_at = ?,
              updated_at = ?
            WHERE id = ?
          `).run(
            params.fillPercent,
            params.batteryPercent,
            params.temperatureC,
            params.status,
            params.timestamp,
            params.timestamp,
            params.timestamp,
            params.binId,
          );
        } else {
          db.prepare(`
            UPDATE smart_bins
            SET
              fill_percent = ?,
              battery_percent = ?,
              temperature_c = ?,
              status = ?,
              last_telemetry_at = ?,
              updated_at = ?
            WHERE id = ?
          `).run(
            params.fillPercent,
            params.batteryPercent,
            params.temperatureC,
            params.status,
            params.timestamp,
            params.timestamp,
            params.binId,
          );
        }

        db.prepare(`
          INSERT INTO bin_telemetry_logs
            (bin_id, fill_percent, battery_percent, temperature_c, source, recorded_by_user_id, recorded_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          params.binId,
          params.fillPercent,
          params.batteryPercent,
          params.temperatureC,
          params.source,
          params.recordedByUserId,
          params.timestamp,
        );

        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      const updated = this.findPublicById(params.binId);
      if (!updated) {
        throw new Error('Failed to load smart bin after telemetry update');
      }
      return updated;
    },

    listTelemetryForBin(binId: number, limit = 30): BinTelemetryRecord[] {
      const rows = db
        .prepare(`
          SELECT
            t.id,
            t.bin_id,
            t.fill_percent,
            t.battery_percent,
            t.temperature_c,
            t.source,
            u.full_name AS recorded_by_name,
            t.recorded_at
          FROM bin_telemetry_logs t
          LEFT JOIN users u ON u.id = t.recorded_by_user_id
          WHERE t.bin_id = ?
          ORDER BY t.id DESC
          LIMIT ?
        `)
        .all(binId, limit) as unknown as TelemetryRow[];

      return rows.reverse().map(mapTelemetry);
    },

    hasOpenOrAcknowledgedAlert(binId: number, alertType: BinAlertType): boolean {
      const row = db
        .prepare(`
          SELECT id FROM bin_alerts
          WHERE bin_id = ? AND alert_type = ? AND status IN ('open', 'acknowledged')
          LIMIT 1
        `)
        .get(binId, alertType) as { id: number } | undefined;
      return row !== undefined;
    },

    createAlert(params: {
      binId: number;
      alertType: BinAlertType;
      severity: BinAlertSeverity;
      message: string;
      createdAt: string;
    }): void {
      db.prepare(`
        INSERT INTO bin_alerts (bin_id, alert_type, severity, message, status, created_at)
        VALUES (?, ?, ?, ?, 'open', ?)
      `).run(params.binId, params.alertType, params.severity, params.message, params.createdAt);
    },

    resolveAlertsByType(binId: number, alertTypes: readonly BinAlertType[], timestamp: string): void {
      if (alertTypes.length === 0) return;
      const placeholders = alertTypes.map(() => '?').join(', ');
      db.prepare(`
        UPDATE bin_alerts
        SET status = 'resolved', resolved_at = ?
        WHERE bin_id = ?
          AND alert_type IN (${placeholders})
          AND status IN ('open', 'acknowledged')
      `).run(timestamp, binId, ...alertTypes);
    },

    listAlerts(filters?: { status?: BinAlertStatus; binId?: number }): BinAlertRecord[] {
      const where: string[] = [];
      const params: SQLInputValue[] = [];

      if (filters?.status) {
        where.push('a.status = ?');
        params.push(filters.status);
      }
      if (filters?.binId) {
        where.push('a.bin_id = ?');
        params.push(filters.binId);
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = db
        .prepare(`
          ${ALERT_SELECT_SQL}
          ${whereSql}
          ORDER BY
            CASE a.status
              WHEN 'open' THEN 1
              WHEN 'acknowledged' THEN 2
              ELSE 3
            END,
            CASE a.severity
              WHEN 'high' THEN 1
              WHEN 'medium' THEN 2
              ELSE 3
            END,
            a.created_at DESC
          LIMIT 100
        `)
        .all(...params) as unknown as AlertRow[];

      return rows.map(mapAlert);
    },

    findAlertById(alertId: number): BinAlertRecord | null {
      const row = db
        .prepare(`${ALERT_SELECT_SQL} WHERE a.id = ?`)
        .get(alertId) as unknown as AlertRow | undefined;
      return row ? mapAlert(row) : null;
    },

    acknowledgeAlert(alertId: number, userId: number, timestamp: string): BinAlertRecord {
      db.prepare(`
        UPDATE bin_alerts
        SET status = 'acknowledged', acknowledged_by_user_id = ?, acknowledged_at = ?
        WHERE id = ? AND status = 'open'
      `).run(userId, timestamp, alertId);

      const updated = this.findAlertById(alertId);
      if (!updated) {
        throw new Error('Failed to load acknowledged alert');
      }
      return updated;
    },

    resolveAlert(alertId: number, timestamp: string): BinAlertRecord {
      db.prepare(`
        UPDATE bin_alerts
        SET status = 'resolved', resolved_at = ?
        WHERE id = ? AND status IN ('open', 'acknowledged')
      `).run(timestamp, alertId);

      const updated = this.findAlertById(alertId);
      if (!updated) {
        throw new Error('Failed to load resolved alert');
      }
      return updated;
    },
  };
}

export type BinsRepository = ReturnType<typeof createBinsRepository>;
