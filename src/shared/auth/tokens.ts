import { createHash, randomBytes, randomUUID } from 'node:crypto';

export function generateRefreshToken() {
  const token = randomBytes(48).toString('base64url');

  return { token, tokenHash: hashToken(token), familyId: randomUUID() };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function refreshTokenExpiry(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}
