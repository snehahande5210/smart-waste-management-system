import { moduleBaseUrl, requestApiJson } from './request.ts';
import type { NotificationRecord, NotificationsFeed } from '../types/waste.ts';

const NOTIFICATIONS_BASE = moduleBaseUrl('/notifications');

export function fetchNotifications(
  token: string,
  params?: { unreadOnly?: boolean; limit?: number },
  signal?: AbortSignal,
): Promise<NotificationsFeed> {
  const qs = new URLSearchParams();
  if (params?.unreadOnly) qs.set('unread', 'true');
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestApiJson(NOTIFICATIONS_BASE, suffix, { token, signal });
}

export function fetchUnreadNotificationCount(
  token: string,
  signal?: AbortSignal,
): Promise<{ unreadCount: number }> {
  return requestApiJson(NOTIFICATIONS_BASE, '/unread-count', { token, signal });
}

export function markNotificationRead(
  token: string,
  notificationId: number,
): Promise<{ notification: NotificationRecord }> {
  return requestApiJson(NOTIFICATIONS_BASE, `/${notificationId}/read`, {
    method: 'PATCH',
    token,
  });
}

export function markAllNotificationsRead(
  token: string,
): Promise<{ updated: number }> {
  return requestApiJson(NOTIFICATIONS_BASE, '/read-all', { method: 'POST', token });
}
