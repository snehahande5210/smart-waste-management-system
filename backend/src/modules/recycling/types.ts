export const RECYCLING_MATERIALS = [
  'Plastic',
  'Paper & Card',
  'Metal',
  'Organic Compost',
  'E-Waste',
] as const;
export type RecyclingMaterial = (typeof RECYCLING_MATERIALS)[number];

export const RECYCLING_BATCH_STATUSES = [
  'Pending Weigh-in',
  'Verified',
  'Processed',
] as const;
export type RecyclingBatchStatus = (typeof RECYCLING_BATCH_STATUSES)[number];

export interface RecyclingBatchRecord {
  id: number;
  batchCode: string;
  material: RecyclingMaterial;
  facility: string;
  weightKg: number;
  status: RecyclingBatchStatus;
  handedOffByName: string | null;
  verifiedByName: string | null;
  handedOffAt: string;
  verifiedAt: string | null;
  processedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecyclingSummary {
  totalBatches: number;
  pendingWeighIn: number;
  verified: number;
  processed: number;
  totalWeightKg: number;
  verifiedWeightKg: number;
  byMaterialKg: Record<RecyclingMaterial, number>;
}

export interface CreateBatchInput {
  material: RecyclingMaterial;
  facility: string;
  weightKg: number;
  notes: string | null;
}

export interface UpdateBatchInput {
  facility?: string;
  weightKg?: number;
  notes?: string | null;
}

export interface VerifyBatchInput {
  weightKg: number | null;
}

export interface ListBatchesQuery {
  search?: string;
  status?: RecyclingBatchStatus;
  material?: RecyclingMaterial;
}
