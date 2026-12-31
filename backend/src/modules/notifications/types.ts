export const NOTIFICATION_MODULES = [
  'bins',
  'complaints',
  'collections',
  'dispatch',
  'recycling',
  'system',
] as const;
export type NotificationModule = (typeof NOTIFICATION_MODULES)[number];

export const NOTIFICATION_SEVERITIES = ['high', 'medium', 'low'] as const;
export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

export const NOTIFICATION_AUDIENCES = ['staff', 'citizens', 'all'] as const;
export type NotificationAudience = (typeof NOTIFICATION_AUDIENCES)[number];

export interface NotificationRecord {
  id: number;
  module: NotificationModule;
  type: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  audience: NotificationAudience;
  recipientUserId: number | null;
  readAt: string | null;
  createdAt: string;
}

export interface RecordNotificationInput {
  module: NotificationModule;
  type: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  audience: NotificationAudience;
  recipientUserId?: number | null;
}

export interface ListNotificationsQuery {
  unreadOnly?: boolean;
  limit?: number;
}

export interface NotificationViewerSummary {
  notifications: NotificationRecord[];
  unreadCount: number;
}
