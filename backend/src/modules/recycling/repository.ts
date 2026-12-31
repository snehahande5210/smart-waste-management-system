import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  ListBatchesQuery,
  RecyclingBatchRecord,
  RecyclingBatchStatus,
  RecyclingMaterial,
  RecyclingSummary,
} from './types.js';

interface BatchJoinedRow {
  id: number;
  batch_code: string;
  material: RecyclingMaterial;
  facility: string;
  weight_kg: number;
  status: RecyclingBatchStatus;
  handed_off_by_name: string | null;
  verified_by_name: string | null;
  handed_off_at: string;
  verified_at: string | null;
  processed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function mapBatch(row: BatchJoinedRow): RecyclingBatchRecord {
  return {
    id: row.id,
    batchCode: row.batch_code,
    material: row.material,
    facility: row.facility,
    weightKg: row.weight_kg,
    status: row.status,
    handedOffByName: row.handed_off_by_name,
    verifiedByName: row.verified_by_name,
    handedOffAt: row.handed_off_at,
    verifiedAt: row.verified_at,
    processedAt: row.processed_at,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const BATCH_SELECT_SQL = `
  SELECT
    rb.id,
    rb.batch_code,
    rb.material,
    rb.facility,
    rb.weight_kg,
    rb.status,
    hu.full_name AS handed_off_by_name,
    vu.full_name AS verified_by_name,
    rb.handed_off_at,
    rb.verified_at,
    rb.processed_at,
    rb.notes,
    rb.created_at,
    rb.updated_at
  FROM recycling_batches rb
  LEFT JOIN users hu ON hu.id = rb.handed_off_by_user_id
  LEFT JOIN users vu ON vu.id = rb.verified_by_user_id
`;

const INITIAL_BATCHES: Array<{
  batchCode: string;
  material: RecyclingMaterial;
  facility: string;
  weightKg: number;
  status: RecyclingBatchStatus;
  notes: string | null;
  hoursAgo: number;
}> = [
  {
    batchCode: 'MRF-2026-118',
    material: 'Plastic',
    facility: 'Sangamner MRF Unit 2',
    weightKg: 420,
    status: 'Verified',
    notes: 'Sorted PET and rigid containers baled.',
    hoursAgo: 3,
  },
  {
    batchCode: 'MRF-2026-117',
    material: 'Organic Compost',
    facility: 'Ward 4 Compost Yard',
    weightKg: 685,
    status: 'Processed',
    notes: 'Aerated windrow compost screened and packed.',
    hoursAgo: 6,
  },
  {
    batchCode: 'MRF-2026-116',
    material: 'Paper & Card',
    facility: 'Sangamner MRF Unit 2',
    weightKg: 230,
    status: 'Pending Weigh-in',
    notes: null,
    hoursAgo: 18,
  },
  {
    batchCode: 'MRF-2026-115',
    material: 'Metal',
    facility: 'Authorized Scrap Partner',
    weightKg: 94,
    status: 'Verified',
    notes: 'Tin and aluminum fraction.',
    hoursAgo: 26,
  },
];

export function createRecyclingRepository(db: DatabaseSync) {
  function seedInitialBatches(): void {
    const countRow = db.prepare('SELECT COUNT(*) AS count FROM recycling_batches').get() as {
      count: number;
    };
    if (countRow.count > 0) {
      return;
    }

    const insert = db.prepare(`
      INSERT INTO recycling_batches
        (batch_code, material, facility, weight_kg, status, handed_off_at, verified_at, processed_at, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = Date.now();
    db.exec('BEGIN;');
    try {
      for (const batch of INITIAL_BATCHES) {
        const ts = new Date(now - batch.hoursAgo * 3_600_000).toISOString();
        insert.run(
          batch.batchCode,
          batch.material,
          batch.facility,
          batch.weightKg,
          batch.status,
          ts,
          batch.status !== 'Pending Weigh-in' ? ts : null,
          batch.status === 'Processed' ? ts : null,
          batch.notes,
          ts,
          ts,
        );
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  return {
    seedInitialBatches,

    batchCodeExists(batchCode: string): boolean {
      const row = db
        .prepare('SELECT id FROM recycling_batches WHERE batch_code = ?')
        .get(batchCode) as { id: number } | undefined;
      return Boolean(row);
    },

    countBatches(): number {
      const row = db
        .prepare('SELECT COUNT(*) AS count FROM recycling_batches')
        .get() as unknown as { count: number };
      return row.count;
    },

    findRawById(id: number): BatchJoinedRow | null {
      const row = db
        .prepare(`${BATCH_SELECT_SQL} WHERE rb.id = ?`)
        .get(id) as unknown as BatchJoinedRow | undefined;
      return row ?? null;
    },

    createBatch(params: {
      batchCode: string;
      material: RecyclingMaterial;
      facility: string;
      weightKg: number;
      notes: string | null;
      handedOffByUserId: number;
      timestamp: string;
    }): RecyclingBatchRecord {
      db.prepare(`
        INSERT INTO recycling_batches
          (batch_code, material, facility, weight_kg, status, handed_off_by_user_id, handed_off_at, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'Pending Weigh-in', ?, ?, ?, ?, ?)
      `).run(
        params.batchCode,
        params.material,
        params.facility,
        params.weightKg,
        params.handedOffByUserId,
        params.timestamp,
        params.notes,
        params.timestamp,
        params.timestamp,
      );

      const created = this.findRawById(
        Number(
          (db.prepare('SELECT id FROM recycling_batches WHERE batch_code = ?').get(params.batchCode) as {
            id: number;
          }).id,
        ),
      );
      if (!created) {
        throw new Error('Failed to load created recycling batch');
      }
      return mapBatch(created);
    },

    listBatches(query: ListBatchesQuery): RecyclingBatchRecord[] {
      const where: string[] = [];
      const params: SQLInputValue[] = [];
      if (query.status) {
        where.push('rb.status = ?');
        params.push(query.status);
      }
      if (query.material) {
        where.push('rb.material = ?');
        params.push(query.material);
      }
      if (query.search) {
        const pattern = `%${query.search}%`;
        where.push('(rb.batch_code LIKE ? OR rb.facility LIKE ? OR rb.notes LIKE ?)');
        params.push(pattern, pattern, pattern);
      }
      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = db
        .prepare(
          `${BATCH_SELECT_SQL} ${whereSql} ORDER BY rb.handed_off_at DESC, rb.id DESC LIMIT 100`,
        )
        .all(...params) as unknown as BatchJoinedRow[];
      return rows.map(mapBatch);
    },

    getSummary(): RecyclingSummary {
      const statusRows = db
        .prepare('SELECT status, COUNT(*) AS count FROM recycling_batches GROUP BY status')
        .all() as unknown as Array<{ status: RecyclingBatchStatus; count: number }>;

      const weightRow = db
        .prepare(
          "SELECT COALESCE(SUM(weight_kg), 0) AS total_kg, COALESCE(SUM(CASE WHEN status != 'Pending Weigh-in' THEN weight_kg ELSE 0 END), 0) AS verified_kg FROM recycling_batches",
        )
        .get() as unknown as { total_kg: number; verified_kg: number };

      const materialRows = db
        .prepare('SELECT material, COALESCE(SUM(weight_kg), 0) AS kg FROM recycling_batches GROUP BY material')
        .all() as unknown as Array<{ material: RecyclingMaterial; kg: number }>;

      const byMaterialKg: Record<RecyclingMaterial, number> = {
        Plastic: 0,
        'Paper & Card': 0,
        Metal: 0,
        'Organic Compost': 0,
        'E-Waste': 0,
      };
      for (const row of materialRows) {
        byMaterialKg[row.material] = Math.round(row.kg * 100) / 100;
      }

      const summary: RecyclingSummary = {
        totalBatches: 0,
        pendingWeighIn: 0,
        verified: 0,
        processed: 0,
        totalWeightKg: Math.round(weightRow.total_kg * 100) / 100,
        verifiedWeightKg: Math.round(weightRow.verified_kg * 100) / 100,
        byMaterialKg,
      };
      for (const row of statusRows) {
        summary.totalBatches += row.count;
        if (row.status === 'Pending Weigh-in') summary.pendingWeighIn = row.count;
        if (row.status === 'Verified') summary.verified = row.count;
        if (row.status === 'Processed') summary.processed = row.count;
      }
      return summary;
    },

    updateBatchFields(
      params: {
        id: number;
        facility?: string;
        weightKg?: number;
        notes?: string | null;
        status?: RecyclingBatchStatus;
        verifiedByUserId?: number;
        verifiedAt?: string;
        processedAt?: string;
      },
      timestamp: string,
    ): RecyclingBatchRecord {
      const sets: string[] = ['updated_at = ?'];
      const values: SQLInputValue[] = [timestamp];
      if (params.facility !== undefined) {
        sets.push('facility = ?');
        values.push(params.facility);
      }
      if (params.weightKg !== undefined) {
        sets.push('weight_kg = ?');
        values.push(params.weightKg);
      }
      if (params.notes !== undefined) {
        sets.push('notes = ?');
        values.push(params.notes);
      }
      if (params.status !== undefined) {
        sets.push('status = ?');
        values.push(params.status);
      }
      if (params.verifiedByUserId !== undefined) {
        sets.push('verified_by_user_id = ?');
        values.push(params.verifiedByUserId);
      }
      if (params.verifiedAt !== undefined) {
        sets.push('verified_at = ?');
        values.push(params.verifiedAt);
      }
      if (params.processedAt !== undefined) {
        sets.push('processed_at = ?');
        values.push(params.processedAt);
      }
      values.push(params.id);
      db.prepare(`UPDATE recycling_batches SET ${sets.join(', ')} WHERE id = ?`).run(
        ...values,
      );

      const updated = this.findRawById(params.id);
      if (!updated) {
        throw new Error('Failed to load updated recycling batch');
      }
      return mapBatch(updated);
    },

    deleteBatch(id: number): void {
      db.prepare('DELETE FROM recycling_batches WHERE id = ?').run(id);
    },
  };
}

export type RecyclingRepository = ReturnType<typeof createRecyclingRepository>;
