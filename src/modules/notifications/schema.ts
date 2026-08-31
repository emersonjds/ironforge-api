import { z } from 'zod';
import { notificationTypeSchema } from '../../shared/domain/enums.js';

export const notificationItemSchema = z.object({
  id: z.uuid(),
  type: notificationTypeSchema,
  athleteId: z.uuid(),
  athleteName: z.string(),
  sessionId: z.uuid().nullable(),
  sessionEndedAt: z.date().nullable(),
  sessionNotes: z.string().nullable(),
  readAt: z.date().nullable(),
  createdAt: z.date(),
});

export const listNotificationsQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  unreadOnly: z.coerce.boolean().optional(),
});

export const notificationListResponseSchema = z.object({
  items: z.array(notificationItemSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
  unreadCount: z.number().int(),
});

export const markNotificationsReadBodySchema = z.object({
  ids: z.array(z.uuid()).min(1).optional(),
});

export const markNotificationsReadResponseSchema = z.object({
  updated: z.number().int(),
});

export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
export type MarkNotificationsReadBody = z.infer<typeof markNotificationsReadBodySchema>;
