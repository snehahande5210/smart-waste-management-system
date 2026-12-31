import { BadRequestError } from '../../common/errors.js';
import type { ListNotificationsQuery } from './types.js';

export function parsePositiveId(raw: string | undefined, label = 'id'): number {
  if (!raw || !/^\d+$/.test(raw)) {
    throw new BadRequestError(`Invalid ${label}: expected a positive integer`);
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new BadRequestError(`Invalid ${label}: expected a positive integer`);
  }
  return value;
}

export function parseListNotificationsQuery(
  query: Record<string, unknown>,
): ListNotificationsQuery {
  const unreadOnly = query.unread === 'true' || query.unread === '1';
  let limit: number | undefined;
  if (typeof query.limit === 'string' && query.limit.trim() !== '') {
    if (!/^\d+$/.test(query.limit.trim())) {
      throw new BadRequestError('limit must be a positive integer');
    }
    limit = Number.parseInt(query.limit.trim(), 10);
    if (!Number.isSafeInteger(limit) || limit <= 0 || limit > 100) {
      throw new BadRequestError('limit must be between 1 and 100');
    }
  }
  return { unreadOnly, limit };
}
