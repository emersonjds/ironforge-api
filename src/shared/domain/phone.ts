import { z } from 'zod';

export const phoneSchema = z
  .string()
  .max(30)
  .regex(/^[\d\s()+-]+$/)
  .refine((raw) => !raw.trim().startsWith('+') || raw.trim().startsWith('+55'))
  .transform((raw) => raw.replace(/\D/g, ''))
  .pipe(z.string().regex(/^(55)?\d{10,11}$/))
  .transform((digits) => (digits.length <= 11 ? `55${digits}` : digits));
