import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL } from '../helpers/env.js';

const owner = postgres(TEST_DATABASE_URL, { max: 1 });

const coachA = randomUUID();
const coachB = randomUUID();

async function seedTwoCoaches() {
  await owner`truncate table plan_templates, coach_profiles, users restart identity cascade`;

  const coaches: [string, string][] = [
    [coachA, 'coach-a'],
    [coachB, 'coach-b'],
  ];

  for (const [id, slug] of coaches) {
    await owner`
      insert into users (id, email, password_hash, display_name)
      values (${id}, ${`${slug}@ironforge.test`}, 'x', ${slug})
    `;
    await owner`insert into coach_profiles (user_id, slug) values (${id}, ${slug})`;
    await owner`
      insert into plan_templates (coach_id, name, weeks)
      values (${id}, ${`${slug} template`}, 4)
    `;
  }
}

async function asAppRole<T>(coachId: string | null, run: (tx: postgres.TransactionSql) => Promise<T>) {
  return owner.begin(async (tx) => {
    await tx`set local role ironforge_app`;

    if (coachId) {
      await tx`select set_config('app.current_coach_id', ${coachId}, true)`;
    }

    return run(tx);
  });
}

describe('row level security', () => {
  beforeEach(seedTwoCoaches);

  afterAll(async () => {
    await owner.end();
  });

  it('exposes only the rows of the coach set in the transaction', async () => {
    const rows = await asAppRole(coachA, (tx) => tx`select coach_id from plan_templates`);

    expect(rows).toHaveLength(1);
    expect(rows[0]!.coach_id).toBe(coachA);
  });

  it('hides every row when no tenant is set', async () => {
    const rows = await asAppRole(null, (tx) => tx`select coach_id from plan_templates`);

    expect(rows).toHaveLength(0);
  });

  it('refuses to write a row into another tenant', async () => {
    await expect(
      asAppRole(
        coachA,
        (tx) => tx`insert into plan_templates (coach_id, name, weeks) values (${coachB}, 'x', 4)`,
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it('does not leak the tenant of one transaction into the next on the same connection', async () => {
    await asAppRole(coachA, (tx) => tx`select coach_id from plan_templates`);

    const rows = await asAppRole(null, (tx) => tx`select coach_id from plan_templates`);

    expect(rows).toHaveLength(0);
  });
});

describe('withTenant', () => {
  it('sets the tenant inside the transaction and clears it after commit', async () => {
    const { createDatabase } = await import('../../src/shared/db/client.js');
    const { withTenant } = await import('../../src/shared/tenancy/with-tenant.js');
    const { db, client } = createDatabase(TEST_DATABASE_URL, 1);

    const inside = await withTenant(db, coachA, async (tx) => {
      const result = await tx.execute<{ value: string | null }>(
        sql`select current_setting('app.current_coach_id', true) as value`,
      );

      return result[0]?.value ?? null;
    });

    const outside = await db.execute<{ value: string | null }>(
      sql`select current_setting('app.current_coach_id', true) as value`,
    );

    expect(inside).toBe(coachA);
    expect(outside[0]?.value ?? '').toBe('');

    await client.end();
  });
});
