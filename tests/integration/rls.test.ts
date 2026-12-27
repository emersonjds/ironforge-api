import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createAthleteRepository } from '../../src/modules/athletes/repository.js';
import { createExercisesRepository } from '../../src/modules/exercises/repository.js';
import { createExercisesService } from '../../src/modules/exercises/service.js';
import { createVideosRepository, type VideosRepository } from '../../src/modules/videos/repository.js';
import { createVideosService } from '../../src/modules/videos/service.js';
import { exerciseDemos, exercises, videos } from '../../src/shared/db/schema/index.js';
import { ConflictError, NotFoundError } from '../../src/shared/http/errors.js';
import type { Storage } from '../../src/shared/storage/s3.js';
import { type Transaction, withTenant } from '../../src/shared/tenancy/with-tenant.js';
import { createTestApp } from '../helpers/app.js';

const { app, db } = await createTestApp();

const COACH_A = '11111111-1111-1111-1111-111111111111';
const COACH_B = '22222222-2222-2222-2222-222222222222';
const ATHLETE_A = '33333333-3333-3333-3333-333333333333';
const VIDEO_CATALOG = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const VIDEO_A = 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000a';
const VIDEO_B = 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000b';
const EXERCISE_CATALOG = 'eeeeeeee-eeee-4eee-8eee-000000000001';
const EXERCISE_A = 'eeeeeeee-eeee-4eee-8eee-00000000000a';
const EXERCISE_B = 'eeeeeeee-eeee-4eee-8eee-00000000000b';
const UPLOAD_SIZE = 1024;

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

const asRestrictedRoleWithoutTenant = <T>(run: (tx: Transaction) => Promise<T>) =>
  db.transaction(async (tx) => {
    await tx.execute(sql`set local role ironforge_app`);
    return run(tx);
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

  describe('athlete coach lookup without a tenant', () => {
    it('finds the active coach as the restricted role for the videos demo read', async () => {
      const coachId = await asRestrictedRoleWithoutTenant((tx) =>
        createVideosRepository().findAthleteCoachId(tx, ATHLETE_A),
      );

      expect(coachId).toBe(COACH_A);
    });

    it('finds the active coach as the restricted role for the coach payment read', async () => {
      const coachId = await asRestrictedRoleWithoutTenant((tx) =>
        createAthleteRepository().findActiveCoachId(tx, ATHLETE_A),
      );

      expect(coachId).toBe(COACH_A);
    });

    it('picks the newest active relation when more than one is active', async () => {
      await db.execute(sql`
        update coach_athlete_relations set started_at = now() - interval '1 day'
      `);
      await db.execute(sql`
        insert into coach_athlete_relations (coach_id, athlete_id, status)
        values (${COACH_B}::uuid, ${ATHLETE_A}::uuid, 'active')
      `);

      const coachId = await createVideosRepository().findAthleteCoachId(db, ATHLETE_A);

      expect(coachId).toBe(COACH_B);
    });
  });

  describe('videos', () => {
    beforeEach(async () => {
      await db.execute(sql`
        insert into videos (id, title, source, status, coach_id, storage_key, size_bytes) values
          (${VIDEO_CATALOG}::uuid, 'Catalog squat', 'youtube', 'ready', null, null, null),
          (${VIDEO_A}::uuid, 'A squat', 'upload', 'pending', ${COACH_A}::uuid, 'coaches/a/videos/a.mp4', ${UPLOAD_SIZE}),
          (${VIDEO_B}::uuid, 'B squat', 'youtube', 'ready', ${COACH_B}::uuid, null, null)
      `);
      await db.execute(sql`
        insert into exercises (id, name, primary_muscle, equipment, movement_pattern, owner_coach_id)
        values (${EXERCISE_CATALOG}::uuid, 'Catalog press', 'chest', 'barbell', 'push_h', null)
      `);
      await db.execute(sql`
        insert into exercise_demos (exercise_id, video_id, coach_id, is_primary) values
          (${EXERCISE_CATALOG}::uuid, ${VIDEO_CATALOG}::uuid, null, true),
          (${EXERCISE_CATALOG}::uuid, ${VIDEO_A}::uuid, null, false),
          (${EXERCISE_CATALOG}::uuid, ${VIDEO_A}::uuid, ${COACH_A}::uuid, true)
      `);
    });

    const videoA = async () => {
      const [row] = await db.select().from(videos).where(eq(videos.id, VIDEO_A));
      return row!;
    };

    const stubStorage = (objectSize: Storage['objectSize']): Storage => ({
      presignPut: async () => 'https://storage.test/put',
      presignGet: async () => 'https://storage.test/get',
      objectSize,
    });

    const buildService = (
      overrides: Partial<VideosRepository> = {},
      storage: Storage | null = stubStorage(async () => UPLOAD_SIZE),
    ) =>
      createVideosService({
        db,
        repository: { ...createVideosRepository(), ...overrides },
        storage,
        athletes: { getOwnProfile: async () => ({ gender: null, videoPerformerPref: 'any' }) },
      });

    const ownedAsBStub = {
      findOwned: async () => ({ row: { ...(await videoA()), coachId: COACH_B }, isPlatform: false }),
    };

    it('shows the catalog and own videos but hides another coach video on an unfiltered query', async () => {
      const rows = await withTenant(db, COACH_B, (tx) =>
        tx.execute<{ title: string }>(sql`select title from videos order by title`),
      );

      expect(rows.map((row) => row.title)).toEqual(['B squat', 'Catalog squat']);
    });

    it('runs the videos service inside the tenant so an unfiltered repository read stays scoped', async () => {
      const service = buildService({
        list: async (tx: Transaction) => {
          const items = await tx.select().from(videos).orderBy(videos.title);
          return { items, total: items.length };
        },
      });

      const page = await service.list(COACH_A, { limit: 50, offset: 0 });

      expect(page.items.map((video) => video.title)).toEqual(['A squat', 'Catalog squat']);
    });

    it('hides another coach video from an unfiltered getById', async () => {
      const service = buildService({
        findVisible: async (tx, _coachId, id) => {
          const [row] = await tx.select().from(videos).where(eq(videos.id, id));
          return row;
        },
      });

      await expect(service.getById(COACH_B, VIDEO_A)).rejects.toBeInstanceOf(NotFoundError);
    });

    it('answers 404 when an unfiltered update reaches another coach video', async () => {
      const service = buildService({
        ...ownedAsBStub,
        update: async (tx, _coachId, id, values) => {
          const [row] = await tx.update(videos).set(values).where(eq(videos.id, id)).returning();
          return row;
        },
      });

      await expect(service.update(COACH_B, VIDEO_A, { title: 'Hijacked' })).rejects.toBeInstanceOf(
        NotFoundError,
      );
      expect((await videoA()).title).toBe('A squat');
    });

    it('leaves another coach video in place on an unfiltered remove', async () => {
      const service = buildService({
        ...ownedAsBStub,
        softDelete: async (tx, _coachId, id) => {
          await tx.delete(exerciseDemos).where(eq(exerciseDemos.videoId, id));
          await tx.update(videos).set({ deletedAt: new Date() }).where(eq(videos.id, id));
        },
      });

      await service.remove(COACH_B, VIDEO_A);

      expect((await videoA()).deletedAt).toBeNull();
      const links = await db.select().from(exerciseDemos).where(eq(exerciseDemos.videoId, VIDEO_A));
      expect(links).toHaveLength(2);
    });

    it('does not confirm another coach upload through an unfiltered complete', async () => {
      const service = buildService({
        ...ownedAsBStub,
        confirmUpload: async (tx, _coachId, id, sizeBytes) => {
          const [row] = await tx
            .update(videos)
            .set({ status: 'ready', sizeBytes })
            .where(eq(videos.id, id))
            .returning();
          return row;
        },
      });

      await expect(service.completeUpload(COACH_B, VIDEO_A)).rejects.toBeInstanceOf(ConflictError);
      expect((await videoA()).status).toBe('pending');
    });

    it('refuses a demo link written into another coach tenant', async () => {
      const service = buildService({
        exerciseVisible: async () => true,
        findVisible: async () => videoA(),
        linkDemo: async (tx, values) => {
          const [row] = await tx
            .insert(exerciseDemos)
            .values({ ...values, coachId: COACH_A })
            .returning();
          return row!;
        },
      });

      await expect(
        service.linkDemo(COACH_B, EXERCISE_CATALOG, { videoId: VIDEO_A, isPrimary: false, coachNote: null }),
      ).rejects.toThrow();
    });

    it('hides another coach demo link from an unfiltered listDemos', async () => {
      const service = buildService({
        listDemos: (tx, exerciseId, _coachId, performerGender) =>
          createVideosRepository().listDemos(tx, exerciseId, COACH_A, performerGender),
      });

      const demos = await service.listDemos({ coachId: COACH_B }, EXERCISE_CATALOG);

      expect(demos.map((demo) => demo.videoId)).toEqual([VIDEO_CATALOG]);
    });

    it('serves only the catalog to an athlete whose relation was terminated', async () => {
      await db.execute(sql`
        update coach_athlete_relations set status = 'terminated', terminated_at = now()
      `);

      const demos = await buildService().listDemos({ athleteId: ATHLETE_A }, EXERCISE_CATALOG);

      expect(demos.map((demo) => demo.videoId)).toEqual([VIDEO_CATALOG]);
    });

    it('keeps the platform demo link to a coach video when the coach deletes it', async () => {
      await buildService().remove(COACH_A, VIDEO_A);

      const links = await db.select().from(exerciseDemos).where(eq(exerciseDemos.videoId, VIDEO_A));
      expect(links.map((link) => link.coachId)).toEqual([null]);
    });

    it('answers 404 when the repository update finds no live row', async () => {
      const service = buildService({ update: async () => undefined });

      await expect(service.update(COACH_A, VIDEO_A, { title: 'Late' })).rejects.toBeInstanceOf(NotFoundError);
    });

    it('does not update a soft-deleted video at the repository', async () => {
      await db.update(videos).set({ deletedAt: new Date() }).where(eq(videos.id, VIDEO_A));

      const row = await withTenant(db, COACH_A, (tx) =>
        createVideosRepository().update(tx, COACH_A, VIDEO_A, { title: 'Ghost' }),
      );

      expect(row).toBeUndefined();
    });

    it('never holds a database transaction open while asking storage for the object', async () => {
      const openTransactions = async () => {
        const rows = await db.execute<{ total: number }>(sql`
          select count(*)::int as total from pg_stat_activity
          where datname = current_database() and state like 'idle in transaction%'
        `);
        return rows[0]?.total ?? 0;
      };
      const seen: number[] = [];
      const service = buildService(
        {},
        stubStorage(async () => {
          seen.push(await openTransactions());
          return UPLOAD_SIZE;
        }),
      );

      await service.completeUpload(COACH_A, VIDEO_A);

      expect(seen).toEqual([0]);
    });

    it('confirms a pending upload only once under concurrent completes', async () => {
      const service = buildService();

      const results = await Promise.allSettled([
        service.completeUpload(COACH_A, VIDEO_A),
        service.completeUpload(COACH_A, VIDEO_A),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      const [rejected] = results.filter((result) => result.status === 'rejected');
      expect(rejected?.status === 'rejected' && rejected.reason).toBeInstanceOf(ConflictError);
      expect((await videoA()).version).toBe(2);
    });
  });

  describe('exercises', () => {
    beforeEach(async () => {
      await db.execute(sql`
        insert into exercises (id, name, primary_muscle, equipment, movement_pattern, owner_coach_id) values
          (${EXERCISE_CATALOG}::uuid, 'Catalog press', 'chest', 'barbell', 'push_h', null),
          (${EXERCISE_A}::uuid, 'A press', 'chest', 'barbell', 'push_h', ${COACH_A}::uuid),
          (${EXERCISE_B}::uuid, 'B press', 'chest', 'barbell', 'push_h', ${COACH_B}::uuid)
      `);
    });

    const exerciseA = async () => {
      const [row] = await db.select().from(exercises).where(eq(exercises.id, EXERCISE_A));
      return row!;
    };

    const buildService = (overrides: Partial<ReturnType<typeof createExercisesRepository>> = {}) =>
      createExercisesService({ db, repository: { ...createExercisesRepository(), ...overrides } });

    const ownedAsBStub = {
      findActiveById: async () => ({ ...(await exerciseA()), ownerCoachId: COACH_B }),
    };

    it('shows the catalog and own exercises but hides another coach exercise on an unfiltered query', async () => {
      const rows = await withTenant(db, COACH_B, (tx) =>
        tx.execute<{ name: string }>(sql`select name from exercises order by name`),
      );

      expect(rows.map((row) => row.name)).toEqual(['B press', 'Catalog press']);
    });

    it('runs the exercises service inside the tenant so an unfiltered repository read stays scoped', async () => {
      const service = buildService({
        list: async (tx: Transaction) => {
          const rows = await tx.select().from(exercises).orderBy(exercises.name);
          const items = rows.map((row) => ({ ...row, variationCount: 0, baseName: null }));
          return { items, total: items.length };
        },
      });

      const page = await service.list({ coachId: COACH_A }, { limit: 50, offset: 0 });

      expect(page.items.map((exercise) => exercise.name)).toEqual(['A press', 'Catalog press']);
    });

    it('hides another coach exercise from an unfiltered getById', async () => {
      const service = buildService({
        findVisibleById: async (tx, _coachId, id) => {
          const [row] = await tx.select().from(exercises).where(eq(exercises.id, id));
          return row;
        },
      });

      await expect(service.getById({ coachId: COACH_B }, EXERCISE_A)).rejects.toBeInstanceOf(NotFoundError);
    });

    it('answers 404 when an unfiltered update reaches another coach exercise', async () => {
      const service = buildService({
        ...ownedAsBStub,
        update: async (tx, _coachId, id, body) => {
          const [row] = await tx.update(exercises).set(body).where(eq(exercises.id, id)).returning();
          return row;
        },
      });

      await expect(service.update(COACH_B, EXERCISE_A, { name: 'Hijacked' })).rejects.toBeInstanceOf(
        NotFoundError,
      );
      expect((await exerciseA()).name).toBe('A press');
    });

    it('leaves another coach exercise in place on an unfiltered remove', async () => {
      const service = buildService({
        ...ownedAsBStub,
        softDelete: async (tx, _coachId, id) => {
          await tx.update(exercises).set({ deletedAt: new Date() }).where(eq(exercises.id, id));
        },
      });

      await service.remove(COACH_B, EXERCISE_A);

      expect((await exerciseA()).deletedAt).toBeNull();
    });

    it('does not update a soft-deleted exercise at the repository', async () => {
      await db.update(exercises).set({ deletedAt: new Date() }).where(eq(exercises.id, EXERCISE_A));

      const row = await withTenant(db, COACH_A, (tx) =>
        createExercisesRepository().update(tx, COACH_A, EXERCISE_A, { name: 'Ghost' }),
      );

      expect(row).toBeUndefined();
    });

    it('answers 404 when the repository update finds no live row', async () => {
      const service = buildService({ update: async () => undefined });

      await expect(service.update(COACH_A, EXERCISE_A, { name: 'Late' })).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  it('keeps the api answering while the policies are in force', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
  });
});
