import { z } from 'zod';

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).default({}),
  }),
});

const DESCRIPTIONS: Record<number, string> = {
  400: 'Request is understood but the operation is not allowed in this state.',
  401: 'Missing or invalid access token.',
  403: 'Authenticated, but this profile cannot perform the operation.',
  404: 'Resource does not exist, or belongs to another tenant.',
  409: 'Conflicts with the current state of the resource.',
  422: 'Payload failed schema validation.',
  429: 'Too many requests; slow down and retry later.',
  503: 'A dependency required by this operation is not configured.',
};

export function errorResponses(...codes: number[]) {
  return Object.fromEntries(
    codes.map((code) => [code, errorSchema.describe(DESCRIPTIONS[code] ?? 'Error.')]),
  );
}
