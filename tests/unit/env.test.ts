import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/shared/config/env.js';
import { TEST_ENV } from '../helpers/env.js';

function envWith(overrides: Partial<NodeJS.ProcessEnv>) {
  return loadEnv({ ...TEST_ENV, ...overrides } as NodeJS.ProcessEnv);
}

describe('loadEnv JWT_SECRET validation', () => {
  it('accepts the fixed test secret used across the suite', () => {
    expect(() => envWith({})).not.toThrow();
  });

  it.each([
    'change-me-in-production-min-32-characters-long',
    'change-me-generate-your-own-secret-see-comment-above',
    'this-is-a-secret-value-that-is-32-chars',
    'your-secret-here-your-secret-here',
    'changeme-changeme-changeme-changeme',
  ])('rejects the known placeholder secret "%s"', (JWT_SECRET) => {
    expect(() => envWith({ JWT_SECRET })).toThrow(/placeholder/i);
  });

  it('rejects a placeholder secret even outside production', () => {
    expect(() =>
      envWith({ NODE_ENV: 'development', JWT_SECRET: 'change-me-in-production-min-32-characters-long' }),
    ).toThrow(/placeholder/i);
  });

  it('rejects a low-entropy secret in production even when it is not a known placeholder', () => {
    expect(() =>
      envWith({ NODE_ENV: 'production', JWT_SECRET: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }),
    ).toThrow(/entropy/i);
  });

  it('allows a low-entropy secret outside production', () => {
    expect(() =>
      envWith({ NODE_ENV: 'development', JWT_SECRET: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }),
    ).not.toThrow();
  });

  it('accepts a random, high-entropy secret in production', () => {
    expect(() =>
      envWith({
        NODE_ENV: 'production',
        JWT_SECRET: 'sYt4kQ9vZpL2hXwR7bNcE1oFdMj8uAgI5rT3nWq6zVxK0lHc',
      }),
    ).not.toThrow();
  });
});

describe('loadEnv DATABASE_SSL', () => {
  it('verifies the certificate by default', () => {
    expect(envWith({}).DATABASE_SSL).toBe('verify-full');
  });

  it('can turn TLS off for a private network database', () => {
    expect(envWith({ DATABASE_SSL: 'disable' }).DATABASE_SSL).toBe('disable');
  });

  it('rejects any other mode', () => {
    expect(() => envWith({ DATABASE_SSL: 'require' })).toThrow();
  });
});
