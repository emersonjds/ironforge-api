import { z } from 'zod';

export const createLeadBodySchema = z
  .strictObject({
    name: z
      .string()
      .normalize('NFC')
      .refine((raw) => !/[\p{Cc}\p{Cf}]/u.test(raw))
      .trim()
      .min(2)
      .max(120),
    email: z.email().max(254).toLowerCase(),
    whatsapp: z
      .string()
      .max(30)
      .regex(/^[\d\s()+-]+$/)
      .transform((raw) => raw.replace(/\D/g, ''))
      .pipe(z.string().regex(/^\d{10,13}$/))
      .optional(),
    audience: z.enum(['coach', 'athlete']).default('coach'),
    studentRange: z
      .enum(['1-15', '16-40', '41-100', '101-250', '250+'])
      .optional()
      .describe('Required when audience is coach, absent when audience is athlete.'),
    consent: z.literal(true),
    website: z.string().max(200).optional(),
    source: z.enum(['lp']).default('lp'),
  })
  .refine(({ audience, studentRange }) => (audience === 'coach') === (studentRange !== undefined), {
    path: ['studentRange'],
    message: 'studentRange is required for a coach lead and absent for an athlete lead.',
  });

export const leadReceivedSchema = z.object({ status: z.literal('received') });

export type CreateLeadBody = z.infer<typeof createLeadBodySchema>;
