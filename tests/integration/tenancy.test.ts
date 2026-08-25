import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { databaseUrlFor, provisionDatabaseFor } from '../helpers/env.js';

await provisionDatabaseFor('tenancy');

const TENANCY_DATABASE_URL = databaseUrlFor('tenancy');
const owner = postgres(TENANCY_DATABASE_URL, { max: 1 });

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

afterAll(async () => {
  await owner.end();
});

describe('row level security', () => {
  beforeEach(seedTwoCoaches);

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

describe('training tables row level security', () => {
  const coachA = randomUUID();
  const coachB = randomUUID();
  const athlete = randomUUID();
  let exerciseId: string;
  let sessionId: string;
  let setLogId: string;

  beforeEach(async () => {
    await owner`truncate table load_history_entries, set_logs, sessions, exercises, coach_athlete_relations, athlete_profiles, coach_profiles, users restart identity cascade`;

    for (const [id, slug] of [
      [coachA, 'training-coach-a'],
      [coachB, 'training-coach-b'],
    ] as [string, string][]) {
      await owner`
        insert into users (id, email, password_hash, display_name)
        values (${id}, ${`${slug}@ironforge.test`}, 'x', ${slug})
      `;
      await owner`insert into coach_profiles (user_id, slug) values (${id}, ${slug})`;
    }

    await owner`
      insert into users (id, email, password_hash, display_name)
      values (${athlete}, 'training-athlete@ironforge.test', 'x', 'training-athlete')
    `;
    await owner`insert into athlete_profiles (user_id, coach_id) values (${athlete}, ${coachA})`;
    await owner`
      insert into coach_athlete_relations (coach_id, athlete_id, status) values (${coachA}, ${athlete}, 'active')
    `;

    const [exercise] = await owner`
      insert into exercises (name, primary_muscle, equipment, movement_pattern)
      values ('Training RLS Exercise', 'chest', 'barbell', 'push_h')
      returning id
    `;
    exerciseId = exercise!.id as string;

    const [session] = await owner`
      insert into sessions (athlete_id, started_at) values (${athlete}, now()) returning id
    `;
    sessionId = session!.id as string;

    const [setLog] = await owner`
      insert into set_logs (session_id, exercise_id, set_index, weight, reps, completed_at)
      values (${sessionId}, ${exerciseId}, 0, 100, 5, now())
      returning id
    `;
    setLogId = setLog!.id as string;

    await owner`
      insert into load_history_entries
        (athlete_id, exercise_id, session_id, set_log_id, weight, reps, set_type, performed_at)
      values (${athlete}, ${exerciseId}, ${sessionId}, ${setLogId}, 100, 5, 'working', now())
    `;
  });

  it('lets the active coach read sessions, set logs and load history', async () => {
    const sessionRows = await asAppRole(coachA, (tx) => tx`select id from sessions`);
    const setLogRows = await asAppRole(coachA, (tx) => tx`select id from set_logs`);
    const historyRows = await asAppRole(coachA, (tx) => tx`select id from load_history_entries`);

    expect(sessionRows).toHaveLength(1);
    expect(setLogRows).toHaveLength(1);
    expect(historyRows).toHaveLength(1);
  });

  it('hides sessions, set logs and load history from a coach without an active relation', async () => {
    const sessionRows = await asAppRole(coachB, (tx) => tx`select id from sessions`);
    const setLogRows = await asAppRole(coachB, (tx) => tx`select id from set_logs`);
    const historyRows = await asAppRole(coachB, (tx) => tx`select id from load_history_entries`);

    expect(sessionRows).toHaveLength(0);
    expect(setLogRows).toHaveLength(0);
    expect(historyRows).toHaveLength(0);
  });

  it('refuses to write sessions, set logs and load history for an athlete outside the tenant', async () => {
    await expect(
      asAppRole(coachB, (tx) => tx`insert into sessions (athlete_id, started_at) values (${athlete}, now())`),
    ).rejects.toThrow(/row-level security/i);

    await expect(
      asAppRole(
        coachB,
        (tx) =>
          tx`insert into set_logs (session_id, exercise_id, set_index, weight, reps, completed_at)
             values (${sessionId}, ${exerciseId}, 1, 100, 5, now())`,
      ),
    ).rejects.toThrow(/row-level security/i);

    await expect(
      asAppRole(
        coachB,
        (tx) =>
          tx`insert into load_history_entries
               (athlete_id, exercise_id, session_id, set_log_id, weight, reps, set_type, performed_at)
             values (${athlete}, ${exerciseId}, ${sessionId}, ${setLogId}, 100, 5, 'working', now())`,
      ),
    ).rejects.toThrow(/row-level security/i);
  });
});

describe('orphan row policies', () => {
  const coachA = randomUUID();
  const coachB = randomUUID();
  const athlete = randomUUID();

  beforeEach(async () => {
    await owner`truncate table assigned_plans, athlete_profiles, coach_athlete_relations, coach_profiles, users, exercises restart identity cascade`;

    for (const [id, slug] of [
      [coachA, 'orphan-coach-a'],
      [coachB, 'orphan-coach-b'],
    ] as [string, string][]) {
      await owner`
        insert into users (id, email, password_hash, display_name)
        values (${id}, ${`${slug}@ironforge.test`}, 'x', ${slug})
      `;
      await owner`insert into coach_profiles (user_id, slug) values (${id}, ${slug})`;
    }

    await owner`
      insert into users (id, email, password_hash, display_name)
      values (${athlete}, 'orphan-athlete@ironforge.test', 'x', 'orphan-athlete')
    `;
    await owner`insert into athlete_profiles (user_id, coach_id) values (${athlete}, null)`;
    await owner`
      insert into assigned_plans (athlete_id, coach_id, name, weeks, start_date)
      values (${athlete}, null, 'Orphan Plan', 4, '2026-01-01')
    `;
  });

  it('hides an orphaned (null coach_id) athlete profile from every tenant', async () => {
    const rowsA = await asAppRole(coachA, (tx) => tx`select user_id from athlete_profiles`);
    const rowsB = await asAppRole(coachB, (tx) => tx`select user_id from athlete_profiles`);

    expect(rowsA).toHaveLength(0);
    expect(rowsB).toHaveLength(0);
  });

  it('hides an orphaned (null coach_id) assigned plan from every tenant', async () => {
    const rowsA = await asAppRole(coachA, (tx) => tx`select id from assigned_plans`);
    const rowsB = await asAppRole(coachB, (tx) => tx`select id from assigned_plans`);

    expect(rowsA).toHaveLength(0);
    expect(rowsB).toHaveLength(0);
  });

  it('refuses to null out coach_id on an athlete profile', async () => {
    await owner`update athlete_profiles set coach_id = ${coachA} where user_id = ${athlete}`;

    await expect(
      asAppRole(coachA, (tx) => tx`update athlete_profiles set coach_id = null where user_id = ${athlete}`),
    ).rejects.toThrow(/row-level security/i);
  });

  it('refuses to null out coach_id on an assigned plan', async () => {
    await owner`update assigned_plans set coach_id = ${coachA} where athlete_id = ${athlete}`;

    await expect(
      asAppRole(coachA, (tx) => tx`update assigned_plans set coach_id = null where athlete_id = ${athlete}`),
    ).rejects.toThrow(/row-level security/i);
  });

  it('refuses to insert a global exercise, requiring an explicit owner', async () => {
    await expect(
      asAppRole(
        coachA,
        (tx) =>
          tx`insert into exercises (name, primary_muscle, equipment, movement_pattern)
             values ('Sneaky Global Exercise', 'chest', 'barbell', 'push_h')`,
      ),
    ).rejects.toThrow(/row-level security/i);
  });
});

describe('video policies', () => {
  const coachA = randomUUID();
  const coachB = randomUUID();
  const exerciseId = randomUUID();
  const platformVideo = randomUUID();
  const coachVideo = randomUUID();

  beforeEach(async () => {
    await owner`truncate table exercise_demos, videos, exercises, coach_profiles, users restart identity cascade`;

    for (const [id, slug] of [
      [coachA, 'video-coach-a'],
      [coachB, 'video-coach-b'],
    ] as [string, string][]) {
      await owner`
        insert into users (id, email, password_hash, display_name)
        values (${id}, ${`${slug}@ironforge.test`}, 'x', ${slug})
      `;
      await owner`insert into coach_profiles (user_id, slug) values (${id}, ${slug})`;
    }

    await owner`
      insert into exercises (id, name, primary_muscle, equipment, movement_pattern)
      values (${exerciseId}, 'Barbell Bench Press', 'chest', 'barbell', 'push_h')
    `;
    await owner`
      insert into videos (id, coach_id, source, title, status, youtube_video_id)
      values (${platformVideo}, null, 'youtube', 'Platform demo', 'ready', 'rT7DgCr-3pg')
    `;
    await owner`
      insert into videos (id, coach_id, source, title, status, youtube_video_id)
      values (${coachVideo}, ${coachA}, 'youtube', 'Coach A demo', 'ready', 'vcBig73ojpE')
    `;
  });

  it('shows the platform catalog and own videos, never another coach video', async () => {
    const rows = await asAppRole(coachB, (tx) => tx`select id, coach_id from videos order by title`);

    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(platformVideo);
  });

  it('refuses to write a video into the platform catalog', async () => {
    await expect(
      asAppRole(
        coachA,
        (tx) => tx`insert into videos (coach_id, source, title, status)
                   values (null, 'youtube', 'Fake platform video', 'ready')`,
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it('refuses to write a video owned by another coach', async () => {
    await expect(
      asAppRole(
        coachA,
        (tx) => tx`insert into videos (coach_id, source, title, status)
                   values (${coachB}, 'youtube', 'Hijacked', 'ready')`,
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it('refuses to create a demo link owned by the platform', async () => {
    await expect(
      asAppRole(
        coachA,
        (tx) => tx`insert into exercise_demos (exercise_id, video_id, coach_id, is_primary)
                   values (${exerciseId}, ${platformVideo}, null, true)`,
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it('refuses to create a demo link owned by another coach', async () => {
    await expect(
      asAppRole(
        coachA,
        (tx) => tx`insert into exercise_demos (exercise_id, video_id, coach_id, is_primary)
                   values (${exerciseId}, ${coachVideo}, ${coachB}, true)`,
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it('allows a coach to link the platform video under their own note', async () => {
    const rows = await asAppRole(
      coachA,
      (tx) => tx`insert into exercise_demos (exercise_id, video_id, coach_id, is_primary, coach_note)
                 values (${exerciseId}, ${platformVideo}, ${coachA}, true, 'Pega aberta')
                 returning video_id, coach_id`,
    );

    expect(rows[0]!.coach_id).toBe(coachA);
  });
});

describe('withTenant', () => {
  it('sets the tenant inside the transaction and clears it after commit', async () => {
    const { createDatabase } = await import('../../src/shared/db/client.js');
    const { withTenant } = await import('../../src/shared/tenancy/with-tenant.js');
    const { db, client } = createDatabase(TENANCY_DATABASE_URL, 1);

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
