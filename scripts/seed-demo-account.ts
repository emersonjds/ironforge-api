import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { loadEnv } from '../src/shared/config/env.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { createDatabase } from '../src/shared/db/client.js';
import {
  assignedPlans,
  athleteProfiles,
  coachAthleteRelations,
  coachProfiles,
  exercises,
  planTemplates,
  users,
} from '../src/shared/db/schema/index.js';
import type { PlanDay } from '../src/shared/domain/plan.js';

const PASSWORD = 'demo-ironforge-2026';
const COACH_EMAIL = 'personal@ironforge.test';
const ATHLETE_EMAIL = 'aluno@ironforge.test';

const PULL_DAY = [
  'Puxada frontal',
  'Remada curvada com barra',
  'Remada sentada na polia',
  'Face pull',
  'Rosca direta com barra',
];

const PUSH_DAY = [
  'Supino reto com barra',
  'Supino inclinado com halteres',
  'Desenvolvimento militar',
  'Elevação lateral com halteres',
  'Tríceps na polia',
];

const env = loadEnv();
const { db, client } = createDatabase(env.DATABASE_URL, 1);

async function upsertUser(email: string, displayName: string) {
  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  if (existing) {
    return existing;
  }

  const [created] = await db
    .insert(users)
    .values({ email, displayName, passwordHash: await hashPassword(PASSWORD) })
    .returning();

  return created!;
}

async function resolveDay(names: string[], label: string, dayName: string): Promise<PlanDay> {
  const rows = await db
    .select({ id: exercises.id, name: exercises.name })
    .from(exercises)
    .where(and(inArray(exercises.name, names), isNull(exercises.ownerCoachId)));

  const byName = new Map(rows.map((row) => [row.name, row.id]));
  const missing = names.filter((name) => !byName.has(name));

  if (missing.length > 0) {
    throw new Error(
      `Catalog is missing: ${missing.join(', ')}. Run "npm run db:seed" first.`,
    );
  }

  return {
    id: randomUUID(),
    slotLabel: label,
    slotIndex: label === 'A' ? 0 : 1,
    name: dayName,
    targetDaysOfWeek: label === 'A' ? [1, 4] : [2, 5],
    exercises: names.map((name, index) => ({
      id: randomUUID(),
      exerciseId: byName.get(name)!,
      order: index,
      targetSets: index === 0 ? 4 : 3,
      repRangeMin: index >= 3 ? 12 : 8,
      repRangeMax: index >= 3 ? 15 : 12,
      restSeconds: index === 0 ? 120 : 90,
      targetRir: 2,
      isSupersetWith: null,
      coachNote:
        index === 0 ? 'Aquece com duas séries leves antes da primeira válida.' : null,
    })),
  };
}

const coachUser = await upsertUser(COACH_EMAIL, 'João Personal');
const athleteUser = await upsertUser(ATHLETE_EMAIL, 'Bruno Aluno');

await db
  .insert(coachProfiles)
  .values({
    userId: coachUser.id,
    slug: 'joao-personal',
    bio: 'Treino musculação há 10 anos. Foco em técnica e progressão consistente.',
    cref: '012345-G/SP',
    specialties: ['chest', 'back_lats'],
  })
  .onConflictDoNothing();

await db
  .insert(athleteProfiles)
  .values({ userId: athleteUser.id, coachId: coachUser.id, onboardingCompleted: true })
  .onConflictDoUpdate({
    target: athleteProfiles.userId,
    set: { coachId: coachUser.id },
  });

await db
  .insert(coachAthleteRelations)
  .values({ coachId: coachUser.id, athleteId: athleteUser.id, status: 'active' })
  .onConflictDoUpdate({
    target: [coachAthleteRelations.coachId, coachAthleteRelations.athleteId],
    set: { status: 'active', terminatedAt: null },
  });

const days = [
  await resolveDay(PULL_DAY, 'A', 'Pull A'),
  await resolveDay(PUSH_DAY, 'B', 'Push B'),
];

const [template] = await db
  .insert(planTemplates)
  .values({
    coachId: coachUser.id,
    name: 'Full Body 4x — Pull e Push',
    weeks: 8,
    targetLevel: 'intermediate',
    targetGoal: 'hypertrophy',
    description: 'Rotina de demonstração com dois dias alternados.',
    days,
  })
  .returning({ id: planTemplates.id });

const [existingPlan] = await db
  .select({ id: assignedPlans.id })
  .from(assignedPlans)
  .where(and(eq(assignedPlans.athleteId, athleteUser.id), isNull(assignedPlans.deletedAt)))
  .limit(1);

if (existingPlan) {
  await db
    .update(assignedPlans)
    .set({ days, coachId: coachUser.id, templateId: template!.id, updatedAt: new Date() })
    .where(eq(assignedPlans.id, existingPlan.id));
} else {
  await db.insert(assignedPlans).values({
    athleteId: athleteUser.id,
    coachId: coachUser.id,
    templateId: template!.id,
    name: 'Full Body 4x — Pull e Push',
    weeks: 8,
    startDate: new Date().toISOString().slice(0, 10),
    status: 'active',
    days,
    coachNotes: 'Foca na execução antes de subir carga. Qualquer dor, me chama.',
  });
}

await client.end();

console.log('Demo account ready.');
console.log(`  coach:   ${COACH_EMAIL} / ${PASSWORD}`);
console.log(`  athlete: ${ATHLETE_EMAIL} / ${PASSWORD}`);
console.log(`  plan:    2 days, ${PULL_DAY.length + PUSH_DAY.length} exercises with real ids`);
