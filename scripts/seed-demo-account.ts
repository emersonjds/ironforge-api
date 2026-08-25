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
  exerciseDemos,
  exercises,
  planTemplates,
  users,
  videos,
} from '../src/shared/db/schema/index.js';
import type { PlanDay } from '../src/shared/domain/plan.js';

const PASSWORD = 'demo-ironforge-2026';
const COACH_EMAIL = 'personal@ironforge.test';
const ATHLETE_EMAIL = 'aluno@ironforge.test';

const BACK_BICEPS_DAY = [
  'Puxada frontal',
  'Remada curvada com barra',
  'Remada sentada na polia',
  'Face pull',
  'Rosca direta com barra',
];

const CHEST_SHOULDERS_DAY = [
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
  await resolveDay(BACK_BICEPS_DAY, 'A', 'Costas e Bíceps'),
  await resolveDay(CHEST_SHOULDERS_DAY, 'B', 'Peito, Ombros e Tríceps'),
];

const [template] = await db
  .insert(planTemplates)
  .values({
    coachId: coachUser.id,
    name: 'Treino AB — Hipertrofia',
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
    name: 'Treino AB — Hipertrofia',
    weeks: 8,
    startDate: new Date().toISOString().slice(0, 10),
    status: 'active',
    days,
    coachNotes: 'Foca na execução antes de subir carga. Qualquer dor, me chama.',
  });
}

const coachDemo = {
  exerciseName: 'Puxada frontal',
  youtubeId: 'CAwf7n6Luuc',
  title: 'Puxada frontal — como eu quero que você faça',
  coachNote: 'Desce controlado em 3 segundos e não deixa o tronco balançar.',
};

const [demoExercise] = await db
  .select({ id: exercises.id })
  .from(exercises)
  .where(and(eq(exercises.name, coachDemo.exerciseName), isNull(exercises.ownerCoachId)))
  .limit(1);

if (demoExercise) {
  const [existingVideo] = await db
    .select({ id: videos.id })
    .from(videos)
    .where(and(eq(videos.coachId, coachUser.id), eq(videos.youtubeVideoId, coachDemo.youtubeId)))
    .limit(1);

  const videoId =
    existingVideo?.id ??
    (
      await db
        .insert(videos)
        .values({
          coachId: coachUser.id,
          source: 'youtube',
          title: coachDemo.title,
          status: 'ready',
          youtubeVideoId: coachDemo.youtubeId,
          thumbnailUrl: `https://i.ytimg.com/vi/${coachDemo.youtubeId}/hqdefault.jpg`,
        })
        .returning({ id: videos.id })
    )[0]!.id;

  await db
    .insert(exerciseDemos)
    .values({
      exerciseId: demoExercise.id,
      videoId,
      coachId: coachUser.id,
      isPrimary: true,
      coachNote: coachDemo.coachNote,
    })
    .onConflictDoUpdate({
      target: [exerciseDemos.exerciseId, exerciseDemos.videoId, exerciseDemos.coachId],
      set: { isPrimary: true, coachNote: coachDemo.coachNote },
    });
}

await client.end();

console.log('Demo account ready.');
console.log(`  coach:   ${COACH_EMAIL} / ${PASSWORD}`);
console.log(`  athlete: ${ATHLETE_EMAIL} / ${PASSWORD}`);
console.log(`  demo:    1 coach video on ${coachDemo.exerciseName}`);
console.log(`  plan:    2 days, ${BACK_BICEPS_DAY.length + CHEST_SHOULDERS_DAY.length} exercises with real ids`);
