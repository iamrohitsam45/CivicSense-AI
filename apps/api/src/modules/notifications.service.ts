import type { NotificationDto } from '@civicsense/shared-types';
import { Notification, type NotificationDoc } from '../db/models';
import { queue } from '../queue';
import { emitToUser } from '../realtime';

export const toNotificationDto = (n: NotificationDoc): NotificationDto => ({
  id: String(n._id),
  type: n.type,
  title: n.title,
  body: n.body,
  complaintId: n.complaint ? String(n.complaint) : undefined,
  read: Boolean(n.readAt),
  createdAt: n.createdAt.toISOString(),
});

export async function notify(
  userIds: string[],
  n: { type: string; title: string; body: string; complaintId?: string },
) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  const body = n.body.slice(0, 500);
  const docs = await Notification.insertMany(ids.map((user) => ({ user, type: n.type, title: n.title.slice(0, 200), body, complaint: n.complaintId ?? null })));
  for (const d of docs) emitToUser(String(d.user), 'notification:new', toNotificationDto(d as unknown as NotificationDoc));
  await queue().add('send-push', { userIds: ids, title: n.title, body, complaintId: n.complaintId });
}
