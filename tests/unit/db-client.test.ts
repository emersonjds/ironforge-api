import { describe, expect, it } from 'vitest';
import { createDatabase, isTransactionPooler } from '../../src/shared/db/client.js';

const LOCAL_URL = 'postgres://ironforge:ironforge@localhost:5432/ironforge';

describe('isTransactionPooler', () => {
  it('detects the poolers we deploy behind', () => {
    const pooled = [
      'postgres://u:p@ep-cool-name-123456-pooler.sa-east-1.aws.neon.tech/db',
      'postgres://u:p@aws-0-sa-east-1.pooler.supabase.com:6543/postgres',
      'postgres://u:p@pgbouncer.internal:6432/ironforge',
      'postgres://u:p@db.internal:5432/ironforge?pgbouncer=true',
    ];

    for (const url of pooled) {
      expect(isTransactionPooler(url), url).toBe(true);
    }
  });

  it('keeps prepared statements on a direct connection', () => {
    const direct = [
      'postgres://ironforge:ironforge@localhost:5432/ironforge',
      'postgres://u:p@ep-cool-name-123456.sa-east-1.aws.neon.tech/db',
      'postgres://u:p@my-db.internal:5432/ironforge',
    ];

    for (const url of direct) {
      expect(isTransactionPooler(url), url).toBe(false);
    }
  });

  it('does not blow up on a malformed url', () => {
    expect(isTransactionPooler('not a url')).toBe(false);
  });
});

describe('createDatabase', () => {
  it('leaves ssl off by default, for the local docker postgres in development', async () => {
    const { client } = createDatabase(LOCAL_URL, 1);

    try {
      expect(client.options.ssl).toBe(false);
    } finally {
      await client.end({ timeout: 0 });
    }
  });

  it('requires a full certificate check when running in production', async () => {
    const { client } = createDatabase(LOCAL_URL, 1, true);

    try {
      expect(client.options.ssl).toBe('verify-full');
    } finally {
      await client.end({ timeout: 0 });
    }
  });

  it('caps every connection with a statement timeout, in dev and production alike', async () => {
    const { client } = createDatabase(LOCAL_URL, 1);

    try {
      expect(client.options.connection.statement_timeout).toBeGreaterThan(0);
    } finally {
      await client.end({ timeout: 0 });
    }
  });
});
