import { describe, expect, it } from 'vitest';
import { phoneSchema } from '../../src/shared/domain/phone.js';

describe('phoneSchema', () => {
  it.each(['(11) 98765-4321', '+55 11 98765-4321', '11987654321'])(
    'normalizes %s to digits with the Brazil code',
    (input) => {
      expect(phoneSchema.parse(input)).toBe('5511987654321');
    },
  );

  it.each(['+1 212 555 0100', '+44 20 7946 0958', '123', 'abc'])('rejects %s', (input) => {
    expect(phoneSchema.safeParse(input).success).toBe(false);
  });
});
