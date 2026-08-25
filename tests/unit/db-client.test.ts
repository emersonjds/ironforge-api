import { describe, expect, it } from 'vitest';
import { isTransactionPooler } from '../../src/shared/db/client.js';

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
