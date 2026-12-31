export const DISPATCH_ROUTE_STATUSES = [
  'Scheduled',
  'En Route',
  'Completed',
  'Cancelled',
] as const;
export type DispatchRouteStatus = (typeof DISPATCH_ROUTE_STATUSES)[number];

export const DISPATCH_STOP_STATUSES = ['Pending', 'Completed', 'Skipped'] as const;
export type DispatchStopStatus = (typeof DISPATCH_STOP_STATUSES)[number];

export const DISPATCH_STOP_TYPES = ['Smart Bin', 'Household'] as const;
export type DispatchStopType = (typeof DISPATCH_STOP_TYPES)[number];

export interface DispatchStopRecord {
  id: number;
  routeId: number;
  sequenceNo: number;
  stopType: DispatchStopType;
  binId: number | null;
  binCode: string | null;
  householdId: number | null;
  householdCode: string | null;
  location: string;
  status: DispatchStopStatus;
  completedByName: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface DispatchRouteRecord {
  id: number;
  routeCode: string;
  zone: string;
  vehicleCode: string;
  driverName: string;
  workerId: number | null;
  workerName: string | null;
  status: DispatchRouteStatus;
  stopsCount: number;
  completedStops: number;
  scheduledDate: string;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DispatchRouteDetail extends DispatchRouteRecord {
  stops: DispatchStopRecord[];
}

export interface DispatchSummary {
  total: number;
  scheduled: number;
  enRoute: number;
  completed: number;
  cancelled: number;
  stopsTotal: number;
  stopsCompleted: number;
}

export interface CreateRouteInput {
  routeCode: string | null;
  zone: string;
  vehicleCode: string;
  driverName: string;
  workerId: number | null;
  scheduledDate: string;
  binIds: number[];
  householdIds: number[];
}

export interface UpdateRouteInput {
  zone?: string;
  vehicleCode?: string;
  driverName?: string;
  workerId?: number | null;
  scheduledDate?: string;
}

export interface AddStopInput {
  binId: number | null;
  householdId: number | null;
}

export interface ListRoutesQuery {
  search?: string;
  status?: DispatchRouteStatus;
  zone?: string;
}
