import { ConflictError, NotFoundError } from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import type { RecordNotificationInput } from '../notifications/types.js';
import type { RecyclingRepository } from './repository.js';
import type {
  CreateBatchInput,
  ListBatchesQuery,
  RecyclingBatchRecord,
  RecyclingSummary,
  UpdateBatchInput,
  VerifyBatchInput,
} from './types.js';

export interface RecyclingServiceOptions {
  repository: RecyclingRepository;
  logger: Logger;
  notify?: (input: RecordNotificationInput) => void;
}

function buildBatchCode(existingCount: number): string {
  const year = new Date().getFullYear();
  const serial = String(100 + existingCount + 1);
  return `MRF-${year}-${serial}`;
}

export function createRecyclingService(options: RecyclingServiceOptions) {
  const { repository, logger } = options;
  const notify = options.notify ?? (() => undefined);

  return {
    listBatches(query: ListBatchesQuery): { batches: RecyclingBatchRecord[]; summary: RecyclingSummary } {
      return { batches: repository.listBatches(query), summary: repository.getSummary() };
    },

    getSummary(): RecyclingSummary {
      return repository.getSummary();
    },

    getBatch(batchId: number): RecyclingBatchRecord {
      const batch = repository.findRawById(batchId);
      if (!batch) {
        throw new NotFoundError('Recycling batch not found');
      }
      return {
        id: batch.id,
        batchCode: batch.batch_code,
        material: batch.material,
        facility: batch.facility,
        weightKg: batch.weight_kg,
        status: batch.status,
        handedOffByName: batch.handed_off_by_name,
        verifiedByName: batch.verified_by_name,
        handedOffAt: batch.handed_off_at,
        verifiedAt: batch.verified_at,
        processedAt: batch.processed_at,
        notes: batch.notes,
        createdAt: batch.created_at,
        updatedAt: batch.updated_at,
      };
    },

    createBatch(input: CreateBatchInput, actorUserId: number): RecyclingBatchRecord {
      const batchCode = buildBatchCode(repository.countBatches());
      if (repository.batchCodeExists(batchCode)) {
        throw new ConflictError('Generated batch code collides; retry the handoff submission');
      }

      const timestamp = new Date().toISOString();
      const batch = repository.createBatch({
        batchCode,
        material: input.material,
        facility: input.facility,
        weightKg: input.weightKg,
        notes: input.notes,
        handedOffByUserId: actorUserId,
        timestamp,
      });

      notify({
        module: 'recycling',
        type: 'BATCH_PENDING_WEIGH_IN',
        severity: 'medium',
        title: `Recycling batch ${batch.batchCode} awaits weigh-in`,
        message: `${batch.weightKg} kg of ${batch.material} handed off to ${batch.facility} and awaiting facility verification.`,
        audience: 'staff',
      });

      logger.info('Recycling batch created', {
        batchId: batch.id,
        batchCode: batch.batchCode,
        material: batch.material,
        weightKg: batch.weightKg,
        actorUserId,
      });
      return batch;
    },

    updateBatch(batchId: number, patch: UpdateBatchInput, actorUserId: number): RecyclingBatchRecord {
      const existing = repository.findRawById(batchId);
      if (!existing) {
        throw new NotFoundError('Recycling batch not found');
      }
      if (existing.status !== 'Pending Weigh-in') {
        throw new ConflictError(`Only Pending Weigh-in batches can be edited (current: ${existing.status})`);
      }
      const updated = repository.updateBatchFields(
        {
          id: batchId,
          facility: patch.facility,
          weightKg: patch.weightKg,
          notes: patch.notes,
        },
        new Date().toISOString(),
      );
      logger.info('Recycling batch updated', { batchId, actorUserId });
      return updated;
    },

    verifyBatch(batchId: number, input: VerifyBatchInput, actorUserId: number): RecyclingBatchRecord {
      const existing = repository.findRawById(batchId);
      if (!existing) {
        throw new NotFoundError('Recycling batch not found');
      }
      if (existing.status !== 'Pending Weigh-in') {
        throw new ConflictError(`Batch is already ${existing.status}`);
      }

      const timestamp = new Date().toISOString();
      const updated = repository.updateBatchFields(
        {
          id: batchId,
          status: 'Verified',
          weightKg: input.weightKg ?? undefined,
          verifiedByUserId: actorUserId,
          verifiedAt: timestamp,
        },
        timestamp,
      );

      notify({
        module: 'recycling',
        type: 'BATCH_VERIFIED',
        severity: 'low',
        title: `Recycling batch ${updated.batchCode} verified`,
        message: `Facility ${updated.facility} confirmed ${updated.weightKg} kg of ${updated.material}.`,
        audience: 'staff',
      });

      logger.info('Recycling batch verified', { batchId, actorUserId, weightKg: updated.weightKg });
      return updated;
    },

    processBatch(batchId: number, actorUserId: number): RecyclingBatchRecord {
      const existing = repository.findRawById(batchId);
      if (!existing) {
        throw new NotFoundError('Recycling batch not found');
      }
      if (existing.status !== 'Verified') {
        throw new ConflictError(`Only Verified batches can be processed (current: ${existing.status})`);
      }

      const timestamp = new Date().toISOString();
      const updated = repository.updateBatchFields(
        { id: batchId, status: 'Processed', processedAt: timestamp },
        timestamp,
      );
      logger.info('Recycling batch processed', { batchId, actorUserId });
      return updated;
    },

    deleteBatch(batchId: number, actorUserId: number): void {
      const existing = repository.findRawById(batchId);
      if (!existing) {
        throw new NotFoundError('Recycling batch not found');
      }
      repository.deleteBatch(batchId);
      logger.info('Recycling batch deleted', { batchId, actorUserId });
    },
  };
}

export type RecyclingService = ReturnType<typeof createRecyclingService>;
