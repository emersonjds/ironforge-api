import { eq, isNull } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { seedGlobalExercises } from '../../src/modules/exercises/repository.js';
import { GLOBAL_EXERCISES } from '../../src/modules/exercises/seed.js';
import { exercises } from '../../src/shared/db/schema/index.js';
import { createTestApp } from '../helpers/app.js';

const { db } = await createTestApp();

describe('global exercise catalog seed', () => {
  it('inserts every catalog entry and links variations to their base exercise', async () => {
    await seedGlobalExercises(db);

    const rows = await db.select().from(exercises).where(isNull(exercises.ownerCoachId));
    expect(rows).toHaveLength(GLOBAL_EXERCISES.length);

    const variations = GLOBAL_EXERCISES.filter((exercise) => exercise.baseExerciseName);
    expect(variations.length).toBeGreaterThan(0);

    for (const variation of variations) {
      const [row] = await db.select().from(exercises).where(eq(exercises.name, variation.name));
      const [base] = await db.select().from(exercises).where(eq(exercises.name, variation.baseExerciseName!));

      expect(row?.baseExerciseId).toBe(base?.id);
    }
  });

  it('is idempotent, never duplicating rows across repeated runs', async () => {
    await seedGlobalExercises(db);
    await seedGlobalExercises(db);

    const rows = await db.select().from(exercises).where(isNull(exercises.ownerCoachId));
    expect(rows).toHaveLength(GLOBAL_EXERCISES.length);
  });

  it('gives every family with a machine-like member a free member, one level deep', async () => {
    await seedGlobalExercises(db);
    const firstRun = await db.select().from(exercises).where(isNull(exercises.ownerCoachId));
    await seedGlobalExercises(db);
    const rows = await db.select().from(exercises).where(isNull(exercises.ownerCoachId));

    expect(rows.map((row) => [row.name, row.baseExerciseId]).sort()).toEqual(
      firstRun.map((row) => [row.name, row.baseExerciseId]).sort(),
    );

    const rowsById = new Map(rows.map((row) => [row.id, row]));
    const machineLike = new Set(['machine', 'cable', 'smith']);
    const families = new Map<string, string[]>();

    for (const row of rows) {
      const familyId = row.baseExerciseId ?? row.id;
      if (row.baseExerciseId) {
        expect(rowsById.get(row.baseExerciseId)?.baseExerciseId, row.name).toBeNull();
      }
      families.set(familyId, [...(families.get(familyId) ?? []), row.equipment]);
    }

    const machineOnlyFamilies = [...families]
      .filter(([, equipment]) => equipment.every((item) => machineLike.has(item)))
      .map(([familyId]) => rowsById.get(familyId)?.name);

    expect(machineOnlyFamilies).toEqual([]);
  });
});
