import { ForbiddenError, NotFoundError } from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import type { PublicUser } from '../auth/types.js';
import type { NotificationsRepository } from './repository.js';
import type {
  ListNotificationsQuery,
  NotificationRecord,
  NotificationViewerSummary,
  RecordNotificationInput,
} from './types.js';

function canView(
  role: PublicUser['role'],
  userId: number,
  row: { audience: string; recipientUserId: number | null },
): boolean {
  if (row.audience === 'all') {
    return true;
  }
  if (row.recipientUserId === userId) {
    return true;
  }
  const isStaff = role === 'admin' || role === 'operator' || role === 'worker';
  return row.audience === 'staff' ? isStaff : row.audience === 'citizens' && role === 'citizen';
}

export function createNotificationsService(options: {
  repository: NotificationsRepository;
  logger: Logger;
}) {
  const { repository, logger } = options;

  return {
    record(input: RecordNotificationInput): NotificationRecord {
      const created = repository.create(input);
      logger.info('Notification recorded', {
        id: created.id,
        module: created.module,
        type: created.type,
        severity: created.severity,
        audience: created.audience,
      });
      return created;
    },

    listForUser(
      user: PublicUser,
      query: ListNotificationsQuery,
    ): NotificationViewerSummary {
      return {
        notifications: repository.listForViewer(user.role, user.id, query),
        unreadCount: repository.unreadCountForViewer(user.role, user.id),
      };
    },

    unreadCountForUser(user: PublicUser): number {
      return repository.unreadCountForViewer(user.role, user.id);
    },

    markRead(notificationId: number, user: PublicUser): NotificationRecord {
      const existing = repository.findById(notificationId);
      if (!existing) {
        throw new NotFoundError('Notification not found');
      }
      if (!canView(user.role, user.id, { audience: existing.audience, recipientUserId: existing.recipient_user_id })) {
        throw new ForbiddenError('You do not have access to this notification');
      }
      return repository.markRead(notificationId, user.id, new Date().toISOString());
    },

    markAllRead(user: PublicUser): { updated: number } {
      return {
        updated: repository.markAllReadForViewer(user.role, user.id, new Date().toISOString()),
      };
    },

    unreadStaffCount(): number {
      return repository.unreadStaffCount();
    },
  };
}

export type NotificationsService = ReturnType<typeof createNotificationsService>;
