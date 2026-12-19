import { z } from 'zod';
import { muscleSchema, pixKeyTypeSchema } from '../../shared/domain/enums.js';

function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

function checkDigit(base: string, weights: number[]): number {
  const sum = weights.reduce((acc, weight, index) => acc + Number(base[index]) * weight, 0);
  const remainder = sum % 11;

  return remainder < 2 ? 0 : 11 - remainder;
}

function isValidCpf(digits: string): boolean {
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) {
    return false;
  }

  const base = digits.slice(0, 9);
  const first = checkDigit(base, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(base + first, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);

  return digits === `${base}${first}${second}`;
}

function isValidCnpj(digits: string): boolean {
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) {
    return false;
  }

  const base = digits.slice(0, 12);
  const first = checkDigit(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(base + first, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);

  return digits === `${base}${first}${second}`;
}

const PIX_VALIDATORS: Record<
  z.infer<typeof pixKeyTypeSchema>,
  (raw: string) => { valid: boolean; normalized: string }
> = {
  cpf: (raw) => {
    const digits = onlyDigits(raw);

    return { valid: digits.length === 11 && isValidCpf(digits), normalized: digits };
  },
  cnpj: (raw) => {
    const digits = onlyDigits(raw);

    return { valid: digits.length === 14 && isValidCnpj(digits), normalized: digits };
  },
  email: (raw) => {
    const normalized = raw.trim().toLowerCase();

    return { valid: z.email().safeParse(normalized).success, normalized };
  },
  phone: (raw) => {
    const trimmed = raw.trim();
    const valid = /^\+55\d{10,11}$/.test(trimmed);

    return { valid, normalized: trimmed };
  },
  random: (raw) => {
    const normalized = raw.trim().toLowerCase();

    return { valid: z.uuid().safeParse(normalized).success, normalized };
  },
};

export const coachProfileSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  slug: z.string(),
  bio: z.string().nullable(),
  cref: z.string().nullable(),
  specialties: z.array(muscleSchema),
  maxAthletes: z.number().int().positive().nullable(),
  activeAthleteCount: z.number().int().nonnegative(),
  pixKey: z.string().nullable(),
  pixKeyType: pixKeyTypeSchema.nullable(),
  monthlyPriceCents: z.number().int().nonnegative().nullable(),
  paymentNotes: z.string().nullable(),
  createdAt: z.date(),
});

export const updateCoachBodySchema = z
  .object({
    displayName: z.string().min(2).max(80).optional(),
    bio: z.string().max(2000).nullable().optional(),
    cref: z.string().max(40).nullable().optional(),
    specialties: z.array(muscleSchema).optional(),
    maxAthletes: z.number().int().positive().nullable().optional(),
    slug: z
      .string()
      .min(3)
      .max(40)
      .regex(/^[a-z0-9-]+$/, 'Slug accepts lowercase letters, numbers and hyphens only.')
      .optional(),
    pixKey: z.string().min(1).max(140).nullable().optional(),
    pixKeyType: pixKeyTypeSchema.nullable().optional(),
    monthlyPriceCents: z.number().int().nonnegative().nullable().optional(),
    paymentNotes: z.string().max(2000).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.pixKey === undefined && data.pixKeyType === undefined) {
      return;
    }

    if (data.pixKey === undefined || data.pixKeyType === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'pixKey and pixKeyType must be provided together.',
        path: [data.pixKey === undefined ? 'pixKey' : 'pixKeyType'],
      });

      return;
    }

    if (data.pixKey === null && data.pixKeyType === null) {
      return;
    }

    if (data.pixKey === null || data.pixKeyType === null) {
      ctx.addIssue({
        code: 'custom',
        message: 'pixKey and pixKeyType must both be set or both be null.',
        path: ['pixKey'],
      });

      return;
    }

    const { valid } = PIX_VALIDATORS[data.pixKeyType](data.pixKey);

    if (!valid) {
      ctx.addIssue({
        code: 'custom',
        message: `pixKey is not a valid ${data.pixKeyType} key.`,
        path: ['pixKey'],
      });
    }
  })
  .transform((data) => {
    if (!data.pixKey || !data.pixKeyType) {
      return data;
    }

    return { ...data, pixKey: PIX_VALIDATORS[data.pixKeyType](data.pixKey).normalized };
  });

export const publicCoachSchema = z.object({
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  bio: z.string().nullable(),
  cref: z.string().nullable(),
  specialties: z.array(muscleSchema),
});

export const slugParamsSchema = z.object({ slug: z.string() });

export type UpdateCoachBody = z.infer<typeof updateCoachBodySchema>;
export type CoachProfileView = z.infer<typeof coachProfileSchema>;
export type PublicCoachView = z.infer<typeof publicCoachSchema>;

const isTimeZone = (value: string) => {
  try {
    return Boolean(new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone);
  } catch {
    return false;
  }
};

export const dashboardQuerySchema = z.object({
  tz: z.string().refine(isTimeZone, 'tz must be an IANA time zone name.').default('America/Sao_Paulo'),
});

const count = z.number().int().nonnegative();

export const coachDashboardSchema = z.object({
  today: z.object({ sessionsCompleted: count, athletesTrained: count }),
  week: z.object({ activeAthletes: count, athletesTrained: count, adherenceRate: z.number().min(0).max(1) }),
  plansEnding: z.array(
    z.object({
      assignmentId: z.uuid(),
      athleteId: z.uuid(),
      athleteName: z.string(),
      planName: z.string(),
      endDate: z.iso.date(),
    }),
  ),
  attention: z.object({
    painFlags: z.array(
      z.object({
        sessionId: z.uuid(),
        athleteId: z.uuid(),
        athleteName: z.string(),
        endedAt: z.date(),
        note: z.string().nullable(),
      }),
    ),
    inactiveAthletes: z.array(
      z.object({ athleteId: z.uuid(), athleteName: z.string(), lastSessionAt: z.date().nullable() }),
    ),
  }),
});

export type CoachDashboard = z.infer<typeof coachDashboardSchema>;

export const retentionQuerySchema = dashboardQuerySchema.extend({
  inactiveDays: z.coerce.number().int().min(3).max(30).default(7),
});

const retentionReasonSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('inactive'), days: count.nullable() }),
  z.object({
    type: z.literal('load_stalled'),
    exerciseId: z.uuid(),
    exerciseName: z.string(),
    topWeight: z.number(),
  }),
  z.object({ type: z.literal('plan_ending'), endDate: z.iso.date() }),
]);

export const coachRetentionSchema = z.object({
  inactiveDays: count,
  items: z.array(
    z.object({
      athleteId: z.uuid(),
      athleteName: z.string(),
      phone: z.string().nullable(),
      lastSessionAt: z.date().nullable(),
      reasons: z.array(retentionReasonSchema),
    }),
  ),
});

export type RetentionReason = z.infer<typeof retentionReasonSchema>;
export type CoachRetention = z.infer<typeof coachRetentionSchema>;
