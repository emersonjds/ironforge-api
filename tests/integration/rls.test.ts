import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import { withTenant, type Transaction } from '../../src/shared/tenancy/with-tenant.js';
import { createVideosRepository } from '../../src/modules/videos/repository.js';
import { createVideosService } from '../../src/modules/videos/service.js';
import { videos } from '../../src/shared/db/schema/index.js';

const { app, db } = await createTestApp();

const COACH_A = '11111111-1111-1111-1111-111111111111';
const COACH_B = '22222222-2222-2222-2222-222222222222';
const ATHLETE_A = '33333333-3333-3333-3333-333333333333';

beforeEach(async () => {
  await db.execute(sql`
    insert into users (id, email, display_name, password_hash) values
      (${COACH_A}::uuid, 'a@rls.test', 'A', 'x'),
      (${COACH_B}::uuid, 'b@rls.test', 'B', 'x'),
      (${ATHLETE_A}::uuid, 'athlete@rls.test', 'Athlete', 'x')
  `);
  await db.execute(sql`
    insert into coach_profiles (user_id, slug) values
      (${COACH_A}::uuid, 'coach-a'), (${COACH_B}::uuid, 'coach-b')
  `);
  await db.execute(sql`
    insert into athlete_profiles (user_id) values (${ATHLETE_A}::uuid)
  `);
  await db.execute(sql`
    insert into coach_athlete_relations (coach_id, athlete_id, status)
    values (${COACH_A}::uuid, ${ATHLETE_A}::uuid, 'active')
  `);
});

describe('row level security', () => {
  it('runs tenant work as the restricted role, not as the table owner', async () => {
    const role = await withTenant(db, COACH_A, async (tx) => {
      const rows = await tx.execute<{ role: string }>(sql`select current_user as role`);
      return rows[0]?.role;
    });

    expect(role).toBe('ironforge_app');
  });

  it('hides another coach athlete even when the query does not filter by coach', async () => {
    const rows = await withTenant(db, COACH_B, (tx) =>
      tx.execute<{ user_id: string }>(sql`select user_id from athlete_profiles`),
    );

    expect(rows).toHaveLength(0);
  });

  it('shows the coach their own athlete through the same unfiltered query', async () => {
    const rows = await withTenant(db, COACH_A, (tx) =>
      tx.execute<{ user_id: string }>(sql`select user_id from athlete_profiles`),
    );

    expect(rows).toHaveLength(1);
  });

  it('refuses to write a row into another coach tenant', async () => {
    const write = withTenant(db, COACH_B, (tx) =>
      tx.execute(sql`
        insert into coach_athlete_relations (coach_id, athlete_id, status)
        values (${COACH_A}::uuid, ${ATHLETE_A}::uuid, 'active')
      `),
    );

    // Drizzle wraps the driver error, so the policy violation is in the cause.
    const error = await write.then(
      () => null,
      (thrown: unknown) => thrown as Error & { cause?: { code?: string } },
    );

    expect(error).not.toBeNull();
    expect(error?.cause?.code).toBe('42501');
  });

  it('leaves no tenant context behind for the next transaction on the connection', async () => {
    await withTenant(db, COACH_A, async () => undefined);

    const rows = await db.execute<{ role: string; coach: string | null }>(
      sql`select current_user as role, current_setting('app.current_coach_id', true) as coach`,
    );

    expect(rows[0]?.role).not.toBe('ironforge_app');
    expect(rows[0]?.coach ?? '').toBe('');
  });

  it('forces the policies on every table that declares one', async () => {
    const rows = await db.execute<{ relname: string }>(sql`
      select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relrowsecurity and not c.relforcerowsecurity
    `);

    expect(rows.map((row) => row.relname)).toEqual([]);
  });

  describe('videos', () => {
    beforeEach(async () => {
      await db.execute(sql`
        insert into videos (title, source, status, coach_id) values
          ('Catalog squat', 'youtube', 'ready', null),
          ('A squat', 'youtube', 'ready', ${COACH_A}::uuid),
          ('B squat', 'youtube', 'ready', ${COACH_B}::uuid)
      `);
    });

    it('shows the catalog and own videos but hides another coach video on an unfiltered query', async () => {
      const rows = await withTenant(db, COACH_B, (tx) =>
        tx.execute<{ title: string }>(sql`select title from videos order by title`),
      );

      expect(rows.map((row) => row.title)).toEqual(['B squat', 'Catalog squat']);
    });

    it('runs the videos service inside the tenant so an unfiltered repository read stays scoped', async () => {
      const service = createVideosService({
        db,
        repository: {
          ...createVideosRepository(),
          list: async (tx: Transaction) => {
            const items = await tx.select().from(videos).orderBy(videos.title);
            return { items, total: items.length };
          },
        },
        storage: null,
        athletes: { getOwnProfile: async () => ({ gender: null, videoPerformerPref: 'any' }) },
      });

      const page = await service.list(COACH_A, { limit: 50, offset: 0 });

      expect(page.items.map((video) => video.title)).toEqual(['A squat', 'Catalog squat']);
    });
  });

  it('keeps the api answering while the policies are in force', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
  });
});
