import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { hashPassword } from '../src/shared/auth/password.js';
import { hashToken } from '../src/shared/auth/tokens.js';
import { loadEnv } from '../src/shared/config/env.js';
import { createDatabase } from '../src/shared/db/client.js';
import {
  assignedPlans,
  athleteInvites,
  athleteProfiles,
  bodyMeasurements,
  coachAthleteRelations,
  coachProfiles,
  exercises,
  loadHistoryEntries,
  planTemplates,
  sessions,
  setLogs,
  users,
} from '../src/shared/db/schema/index.js';
import type { EXPERIENCE_LEVELS, GOALS } from '../src/shared/domain/enums.js';
import type { PlanDay, WeekConfig } from '../src/shared/domain/plan.js';
import { linkPlatformDemos } from './seed-demos.js';

type Goal = (typeof GOALS)[number];
type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

const env = loadEnv();

if (env.NODE_ENV === 'production' && process.env.SEED_DEMO_ALLOW_PRODUCTION !== 'true') {
  throw new Error(
    'Refusing to seed demo data against NODE_ENV=production. Set SEED_DEMO_ALLOW_PRODUCTION=true to override.',
  );
}

const PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'ironforge-dev-seed-9821';
const PANEL_URL = process.env.SEED_DEMO_PANEL_URL ?? 'http://localhost:3000';
const COACH_EMAIL = process.env.SEED_DEMO_COACH_EMAIL ?? 'personal@ironforge.test';
const COACH_NAME = process.env.SEED_DEMO_COACH_NAME ?? 'João Personal';
const COACH_SLUG = process.env.SEED_DEMO_COACH_SLUG ?? 'joao-personal';
const SINGLE_ATHLETE = process.env.SEED_DEMO_ATHLETE?.split('|');

const { db, client } = createDatabase(env.DATABASE_URL, 1);

type ExerciseSpec = {
  name: string;
  targetSets: number;
  repRangeMin: number;
  repRangeMax: number;
  restSeconds: number;
  targetRir: number;
  coachNote?: string;
};

type DaySpec = {
  slotLabel: string;
  slotIndex: number;
  name: string;
  targetDaysOfWeek: number[];
  exercises: ExerciseSpec[];
};

type TemplateSpec = {
  key: 'abcd' | 'full_body' | 'upper_lower' | 'push_pull_legs';
  name: string;
  weeks: number;
  targetLevel: ExperienceLevel;
  targetGoal: Goal;
  description: string;
  days: DaySpec[];
};

const TEMPLATES: TemplateSpec[] = [
  {
    key: 'abcd',
    name: 'Treino ABCD — Hipertrofia',
    weeks: 8,
    targetLevel: 'intermediate',
    targetGoal: 'hypertrophy',
    description: 'Divisão em quatro dias, um grupo muscular por sessão, foco em volume.',
    days: [
      {
        slotLabel: 'A',
        slotIndex: 0,
        name: 'Peito e Tríceps',
        targetDaysOfWeek: [1],
        exercises: [
          {
            name: 'Supino reto com barra',
            targetSets: 4,
            repRangeMin: 6,
            repRangeMax: 10,
            restSeconds: 120,
            targetRir: 2,
            coachNote: 'Aquece com duas séries leves antes da primeira válida.',
          },
          {
            name: 'Supino inclinado com halteres',
            targetSets: 3,
            repRangeMin: 8,
            repRangeMax: 12,
            restSeconds: 90,
            targetRir: 2,
          },
          {
            name: 'Crucifixo no cabo',
            targetSets: 3,
            repRangeMin: 12,
            repRangeMax: 15,
            restSeconds: 60,
            targetRir: 1,
          },
          {
            name: 'Tríceps na polia',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 15,
            restSeconds: 60,
            targetRir: 1,
          },
          {
            name: 'Tríceps testa',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 12,
            restSeconds: 75,
            targetRir: 2,
          },
        ],
      },
      {
        slotLabel: 'B',
        slotIndex: 1,
        name: 'Costas e Bíceps',
        targetDaysOfWeek: [2],
        exercises: [
          {
            name: 'Puxada frontal',
            targetSets: 4,
            repRangeMin: 8,
            repRangeMax: 12,
            restSeconds: 90,
            targetRir: 2,
          },
          {
            name: 'Remada curvada com barra',
            targetSets: 4,
            repRangeMin: 6,
            repRangeMax: 10,
            restSeconds: 120,
            targetRir: 2,
            coachNote: 'Não arredonde a lombar.',
          },
          {
            name: 'Remada sentada na polia',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 12,
            restSeconds: 90,
            targetRir: 2,
          },
          {
            name: 'Rosca direta com barra',
            targetSets: 3,
            repRangeMin: 8,
            repRangeMax: 12,
            restSeconds: 60,
            targetRir: 1,
          },
          {
            name: 'Rosca martelo',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 12,
            restSeconds: 60,
            targetRir: 1,
          },
        ],
      },
      {
        slotLabel: 'C',
        slotIndex: 2,
        name: 'Pernas',
        targetDaysOfWeek: [4],
        exercises: [
          {
            name: 'Agachamento livre com barra',
            targetSets: 4,
            repRangeMin: 6,
            repRangeMax: 10,
            restSeconds: 150,
            targetRir: 2,
            coachNote: 'Desce até a paralela, joelho alinhado com o pé.',
          },
          {
            name: 'Leg press',
            targetSets: 4,
            repRangeMin: 10,
            repRangeMax: 12,
            restSeconds: 120,
            targetRir: 2,
          },
          {
            name: 'Cadeira extensora',
            targetSets: 3,
            repRangeMin: 12,
            repRangeMax: 15,
            restSeconds: 60,
            targetRir: 1,
          },
          {
            name: 'Mesa flexora',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 12,
            restSeconds: 60,
            targetRir: 1,
          },
          {
            name: 'Panturrilha em pé',
            targetSets: 4,
            repRangeMin: 12,
            repRangeMax: 20,
            restSeconds: 45,
            targetRir: 1,
          },
        ],
      },
      {
        slotLabel: 'D',
        slotIndex: 3,
        name: 'Ombro e Core',
        targetDaysOfWeek: [5],
        exercises: [
          {
            name: 'Desenvolvimento militar',
            targetSets: 4,
            repRangeMin: 6,
            repRangeMax: 10,
            restSeconds: 120,
            targetRir: 2,
          },
          {
            name: 'Elevação lateral com halteres',
            targetSets: 3,
            repRangeMin: 12,
            repRangeMax: 15,
            restSeconds: 60,
            targetRir: 1,
          },
          {
            name: 'Face pull',
            targetSets: 3,
            repRangeMin: 12,
            repRangeMax: 15,
            restSeconds: 60,
            targetRir: 1,
          },
          { name: 'Prancha', targetSets: 3, repRangeMin: 30, repRangeMax: 60, restSeconds: 45, targetRir: 0 },
          {
            name: 'Abdominal na polia',
            targetSets: 3,
            repRangeMin: 12,
            repRangeMax: 15,
            restSeconds: 60,
            targetRir: 1,
          },
        ],
      },
    ],
  },
  {
    key: 'full_body',
    name: 'Full Body — Base',
    weeks: 6,
    targetLevel: 'beginner',
    targetGoal: 'recomp',
    description: 'Corpo inteiro três vezes por semana, foco em técnica e consistência.',
    days: [
      {
        slotLabel: 'A',
        slotIndex: 0,
        name: 'Corpo Inteiro',
        targetDaysOfWeek: [1, 3, 5],
        exercises: [
          {
            name: 'Agachamento goblet',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 12,
            restSeconds: 90,
            targetRir: 2,
          },
          {
            name: 'Levantamento terra romeno',
            targetSets: 3,
            repRangeMin: 8,
            repRangeMax: 10,
            restSeconds: 90,
            targetRir: 2,
          },
          {
            name: 'Supino reto no smith',
            targetSets: 3,
            repRangeMin: 8,
            repRangeMax: 12,
            restSeconds: 90,
            targetRir: 2,
          },
          {
            name: 'Remada cavalinho',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 12,
            restSeconds: 90,
            targetRir: 2,
          },
          {
            name: 'Desenvolvimento com halteres',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 12,
            restSeconds: 75,
            targetRir: 2,
          },
          { name: 'Prancha', targetSets: 3, repRangeMin: 30, repRangeMax: 45, restSeconds: 45, targetRir: 0 },
        ],
      },
    ],
  },
  {
    key: 'upper_lower',
    name: 'Upper/Lower — Força',
    weeks: 7,
    targetLevel: 'advanced',
    targetGoal: 'strength',
    description: 'Dois dias alternados quatro vezes por semana, foco em cargas de força.',
    days: [
      {
        slotLabel: 'A',
        slotIndex: 0,
        name: 'Upper',
        targetDaysOfWeek: [1, 4],
        exercises: [
          {
            name: 'Supino reto com barra',
            targetSets: 5,
            repRangeMin: 3,
            repRangeMax: 6,
            restSeconds: 180,
            targetRir: 1,
          },
          {
            name: 'Remada curvada com barra',
            targetSets: 5,
            repRangeMin: 3,
            repRangeMax: 6,
            restSeconds: 180,
            targetRir: 1,
          },
          {
            name: 'Desenvolvimento militar',
            targetSets: 4,
            repRangeMin: 5,
            repRangeMax: 8,
            restSeconds: 120,
            targetRir: 1,
          },
          {
            name: 'Puxada frontal',
            targetSets: 3,
            repRangeMin: 8,
            repRangeMax: 10,
            restSeconds: 90,
            targetRir: 1,
          },
        ],
      },
      {
        slotLabel: 'B',
        slotIndex: 1,
        name: 'Lower',
        targetDaysOfWeek: [2, 5],
        exercises: [
          {
            name: 'Agachamento livre com barra',
            targetSets: 5,
            repRangeMin: 3,
            repRangeMax: 6,
            restSeconds: 180,
            targetRir: 1,
          },
          {
            name: 'Levantamento terra',
            targetSets: 4,
            repRangeMin: 3,
            repRangeMax: 5,
            restSeconds: 180,
            targetRir: 1,
            coachNote: 'Quadril e ombro sobem juntos, barra sempre colada na perna.',
          },
          {
            name: 'Leg press',
            targetSets: 3,
            repRangeMin: 8,
            repRangeMax: 10,
            restSeconds: 120,
            targetRir: 1,
          },
          {
            name: 'Panturrilha sentado',
            targetSets: 4,
            repRangeMin: 12,
            repRangeMax: 15,
            restSeconds: 45,
            targetRir: 1,
          },
        ],
      },
    ],
  },
  {
    key: 'push_pull_legs',
    name: 'Push/Pull/Legs — Hipertrofia',
    weeks: 6,
    targetLevel: 'intermediate',
    targetGoal: 'hypertrophy',
    description: 'Empurrar, puxar e pernas em três dias, volume moderado com progressão de carga.',
    days: [
      {
        slotLabel: 'A',
        slotIndex: 0,
        name: 'Push',
        targetDaysOfWeek: [1],
        exercises: [
          {
            name: 'Supino reto com halteres',
            targetSets: 4,
            repRangeMin: 6,
            repRangeMax: 10,
            restSeconds: 120,
            targetRir: 2,
            coachNote: 'Escápulas encaixadas no banco durante toda a série.',
          },
          {
            name: 'Desenvolvimento com halteres',
            targetSets: 3,
            repRangeMin: 8,
            repRangeMax: 12,
            restSeconds: 90,
            targetRir: 2,
          },
          {
            name: 'Voador peck deck',
            targetSets: 3,
            repRangeMin: 12,
            repRangeMax: 15,
            restSeconds: 60,
            targetRir: 1,
          },
          {
            name: 'Elevação lateral no cabo',
            targetSets: 3,
            repRangeMin: 12,
            repRangeMax: 15,
            restSeconds: 60,
            targetRir: 1,
          },
          {
            name: 'Tríceps corda na polia',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 15,
            restSeconds: 60,
            targetRir: 1,
          },
        ],
      },
      {
        slotLabel: 'B',
        slotIndex: 1,
        name: 'Pull',
        targetDaysOfWeek: [3],
        exercises: [
          {
            name: 'Barra fixa pronada',
            targetSets: 4,
            repRangeMin: 6,
            repRangeMax: 10,
            restSeconds: 120,
            targetRir: 2,
          },
          {
            name: 'Remada com apoio no peito',
            targetSets: 4,
            repRangeMin: 8,
            repRangeMax: 12,
            restSeconds: 90,
            targetRir: 2,
          },
          {
            name: 'Puxada unilateral no pulley',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 12,
            restSeconds: 75,
            targetRir: 2,
          },
          {
            name: 'Crucifixo inverso na polia',
            targetSets: 3,
            repRangeMin: 12,
            repRangeMax: 15,
            restSeconds: 60,
            targetRir: 1,
          },
          {
            name: 'Rosca alternada com halteres',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 12,
            restSeconds: 60,
            targetRir: 1,
          },
        ],
      },
      {
        slotLabel: 'C',
        slotIndex: 2,
        name: 'Legs',
        targetDaysOfWeek: [5],
        exercises: [
          {
            name: 'Agachamento no hack',
            targetSets: 4,
            repRangeMin: 8,
            repRangeMax: 12,
            restSeconds: 120,
            targetRir: 2,
            coachNote: 'Amplitude completa, sem tirar o quadril do encosto.',
          },
          {
            name: 'Levantamento terra romeno com halteres',
            targetSets: 3,
            repRangeMin: 8,
            repRangeMax: 10,
            restSeconds: 90,
            targetRir: 2,
          },
          {
            name: 'Cadeira extensora',
            targetSets: 3,
            repRangeMin: 12,
            repRangeMax: 15,
            restSeconds: 60,
            targetRir: 1,
          },
          {
            name: 'Mesa flexora',
            targetSets: 3,
            repRangeMin: 10,
            repRangeMax: 12,
            restSeconds: 60,
            targetRir: 1,
          },
          {
            name: 'Panturrilha no leg press',
            targetSets: 4,
            repRangeMin: 12,
            repRangeMax: 20,
            restSeconds: 45,
            targetRir: 1,
          },
        ],
      },
    ],
  },
];

type HistoryConfig = {
  weeksCount: number;
  failWeek: number;
  skipWeek: number;
  startBodyweightKg: number;
  bodyweightWeeklyDeltaKg: number;
};

type AthleteSpec = {
  key: string;
  email: string;
  displayName: string;
  goal: Goal;
  experienceLevel: ExperienceLevel;
  restrictions: string[];
  relationStatus: 'active' | 'suspended';
  templateKey: TemplateSpec['key'] | null;
  history: HistoryConfig | null;
};

const ATHLETES: AthleteSpec[] = [
  {
    key: 'bruno',
    email: 'aluno@ironforge.test',
    displayName: 'Bruno Aluno',
    goal: 'hypertrophy',
    experienceLevel: 'intermediate',
    restrictions: [],
    relationStatus: 'active',
    templateKey: 'abcd',
    history: {
      weeksCount: 8,
      failWeek: 3,
      skipWeek: 6,
      startBodyweightKg: 82,
      bodyweightWeeklyDeltaKg: 0.15,
    },
  },
  {
    key: 'carla',
    email: 'aluno.carla@ironforge.test',
    displayName: 'Carla Souza',
    goal: 'strength',
    experienceLevel: 'advanced',
    restrictions: [],
    relationStatus: 'active',
    templateKey: 'upper_lower',
    history: {
      weeksCount: 7,
      failWeek: 5,
      skipWeek: 3,
      startBodyweightKg: 63,
      bodyweightWeeklyDeltaKg: 0.05,
    },
  },
  {
    key: 'diego',
    email: 'aluno.diego@ironforge.test',
    displayName: 'Diego Alves',
    goal: 'cutting',
    experienceLevel: 'intermediate',
    restrictions: ['Dor no joelho direito — evitar agachamento profundo'],
    relationStatus: 'active',
    templateKey: 'full_body',
    history: {
      weeksCount: 6,
      failWeek: 4,
      skipWeek: 2,
      startBodyweightKg: 92,
      bodyweightWeeklyDeltaKg: -0.3,
    },
  },
  {
    key: 'gabriel',
    email: 'aluno.gabriel@ironforge.test',
    displayName: 'Gabriel Rocha',
    goal: 'hypertrophy',
    experienceLevel: 'advanced',
    restrictions: [],
    relationStatus: 'active',
    templateKey: 'abcd',
    history: { weeksCount: 8, failWeek: 6, skipWeek: 3, startBodyweightKg: 88, bodyweightWeeklyDeltaKg: 0.1 },
  },
  {
    key: 'fernanda',
    email: 'aluno.fernanda@ironforge.test',
    displayName: 'Fernanda Lima',
    goal: 'recomp',
    experienceLevel: 'beginner',
    restrictions: [],
    relationStatus: 'active',
    templateKey: 'full_body',
    history: null,
  },
  {
    key: 'helena',
    email: 'aluno.helena@ironforge.test',
    displayName: 'Helena Martins',
    goal: 'hypertrophy',
    experienceLevel: 'intermediate',
    restrictions: [],
    relationStatus: 'active',
    templateKey: null,
    history: null,
  },
  {
    key: 'igor',
    email: 'aluno.igor@ironforge.test',
    displayName: 'Igor Nunes',
    goal: 'strength',
    experienceLevel: 'intermediate',
    restrictions: [],
    relationStatus: 'suspended',
    templateKey: null,
    history: null,
  },
];

const PENDING_INVITE_EMAIL = 'convite.pendente@ironforge.test';

const LOAD_PROFILE: Record<string, { base: number; weeklyIncrement: number; roundTo: number }> = {
  'Supino reto com barra': { base: 40, weeklyIncrement: 1.25, roundTo: 1.25 },
  'Supino inclinado com halteres': { base: 16, weeklyIncrement: 0.5, roundTo: 1 },
  'Crucifixo no cabo': { base: 10, weeklyIncrement: 0.5, roundTo: 2.5 },
  'Tríceps na polia': { base: 15, weeklyIncrement: 0.75, roundTo: 1.25 },
  'Tríceps testa': { base: 15, weeklyIncrement: 0.75, roundTo: 1.25 },
  'Puxada frontal': { base: 35, weeklyIncrement: 1.25, roundTo: 2.5 },
  'Remada curvada com barra': { base: 35, weeklyIncrement: 1.25, roundTo: 1.25 },
  'Remada sentada na polia': { base: 35, weeklyIncrement: 1.5, roundTo: 2.5 },
  'Rosca direta com barra': { base: 20, weeklyIncrement: 0.5, roundTo: 1.25 },
  'Rosca martelo': { base: 10, weeklyIncrement: 0.4, roundTo: 1 },
  'Agachamento livre com barra': { base: 45, weeklyIncrement: 1.5, roundTo: 2.5 },
  'Leg press': { base: 90, weeklyIncrement: 3, roundTo: 5 },
  'Cadeira extensora': { base: 25, weeklyIncrement: 1, roundTo: 2.5 },
  'Mesa flexora': { base: 20, weeklyIncrement: 1, roundTo: 2.5 },
  'Panturrilha em pé': { base: 40, weeklyIncrement: 1.5, roundTo: 2.5 },
  'Desenvolvimento militar': { base: 25, weeklyIncrement: 0.75, roundTo: 1.25 },
  'Elevação lateral com halteres': { base: 6, weeklyIncrement: 0.25, roundTo: 1 },
  'Face pull': { base: 15, weeklyIncrement: 0.5, roundTo: 2.5 },
  Prancha: { base: 0, weeklyIncrement: 0, roundTo: 1 },
  'Abdominal na polia': { base: 15, weeklyIncrement: 0.75, roundTo: 2.5 },
  'Agachamento goblet': { base: 12, weeklyIncrement: 0.5, roundTo: 1 },
  'Levantamento terra romeno': { base: 40, weeklyIncrement: 1.25, roundTo: 2.5 },
  'Supino reto no smith': { base: 30, weeklyIncrement: 1, roundTo: 2.5 },
  'Remada cavalinho': { base: 30, weeklyIncrement: 1, roundTo: 2.5 },
  'Desenvolvimento com halteres': { base: 12, weeklyIncrement: 0.4, roundTo: 1 },
  'Levantamento terra': { base: 60, weeklyIncrement: 2, roundTo: 2.5 },
  'Panturrilha sentado': { base: 30, weeklyIncrement: 1.25, roundTo: 2.5 },
};

const LEVEL_MULTIPLIER: Record<ExperienceLevel, number> = { beginner: 0.65, intermediate: 1, advanced: 1.3 };
const GOAL_PROGRESS_FACTOR: Record<Goal, number> = {
  hypertrophy: 1,
  strength: 1.1,
  cutting: 0.4,
  recomp: 0.6,
};
const WEEK_OFFSETS: Record<number, number[]> = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4] };

function mulberry32(seed: number) {
  let a = seed;

  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFromString(input: string): number {
  let hash = 0;

  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }

  return hash >>> 0;
}

function roundToStep(value: number, step: number): number {
  return Math.max(step, Math.round(value / step) * step);
}

function workingWeight(
  exerciseName: string,
  weekIndex: number,
  level: ExperienceLevel,
  goal: Goal,
  isFailWeek: boolean,
): number {
  const profile = LOAD_PROFILE[exerciseName];

  if (!profile) {
    throw new Error(`No load profile for "${exerciseName}". Add one to LOAD_PROFILE.`);
  }

  if (profile.base === 0) {
    return 0;
  }

  const raw =
    profile.base * LEVEL_MULTIPLIER[level] + profile.weeklyIncrement * GOAL_PROGRESS_FACTOR[goal] * weekIndex;
  const adjusted = isFailWeek ? raw * 0.92 : raw;

  return roundToStep(adjusted, profile.roundTo);
}

function buildWeekConfigs(weeks: number): WeekConfig[] {
  const deloadWeek = weeks >= 6 ? Math.ceil(weeks / 2) : null;

  return Array.from({ length: weeks }, (_, index) => {
    const weekNumber = index + 1;
    const isDeload = weekNumber === deloadWeek;
    const progress = index / Math.max(weeks - 1, 1);

    return {
      weekNumber,
      volumeMultiplier: isDeload ? 0.7 : Math.round((0.9 + progress * 0.3) * 10) / 10,
      rir: isDeload ? 4 : Math.max(0, 3 - Math.round(progress * 3)),
      intensityNote: isDeload ? 'Semana de descarga: reduz volume e sobe o RIR.' : null,
    };
  });
}

function buildDay(exerciseIdByName: Map<string, string>, spec: DaySpec): PlanDay {
  return {
    id: randomUUID(),
    slotLabel: spec.slotLabel,
    slotIndex: spec.slotIndex,
    name: spec.name,
    targetDaysOfWeek: spec.targetDaysOfWeek,
    exercises: spec.exercises.map((exercise, index) => ({
      id: randomUUID(),
      exerciseId: exerciseIdByName.get(exercise.name)!,
      order: index,
      targetSets: exercise.targetSets,
      repRangeMin: exercise.repRangeMin,
      repRangeMax: exercise.repRangeMax,
      restSeconds: exercise.restSeconds,
      targetRir: exercise.targetRir,
      isSupersetWith: null,
      coachNote: exercise.coachNote ?? null,
    })),
  };
}

async function resolveExerciseIds(): Promise<Map<string, string>> {
  const [catalogRow] = await db
    .select({ id: exercises.id })
    .from(exercises)
    .where(isNull(exercises.ownerCoachId))
    .limit(1);

  if (!catalogRow) {
    throw new Error('Global exercise catalog is empty. Run "npm run db:seed" first.');
  }

  const names = new Set<string>();

  for (const template of TEMPLATES) {
    for (const day of template.days) {
      for (const exercise of day.exercises) {
        names.add(exercise.name);
      }
    }
  }

  const rows = await db
    .select({ id: exercises.id, name: exercises.name })
    .from(exercises)
    .where(and(inArray(exercises.name, [...names]), isNull(exercises.ownerCoachId)));

  const byName = new Map(rows.map((row) => [row.name, row.id]));
  const missing = [...names].filter((name) => !byName.has(name));

  if (missing.length > 0) {
    throw new Error(`Catalog is missing: ${missing.join(', ')}. Run "npm run db:seed" first.`);
  }

  return byName;
}

async function upsertUser(email: string, displayName: string) {
  const passwordHash = await hashPassword(PASSWORD);
  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  if (existing) {
    const [updated] = await db
      .update(users)
      .set({ displayName, passwordHash, updatedAt: new Date() })
      .where(eq(users.id, existing.id))
      .returning();

    return updated!;
  }

  const [created] = await db.insert(users).values({ email, displayName, passwordHash }).returning();

  return created!;
}

async function seedCoach() {
  const coachUser = await upsertUser(COACH_EMAIL, COACH_NAME);

  await db
    .insert(coachProfiles)
    .values({
      userId: coachUser.id,
      slug: COACH_SLUG,
      bio: 'Personal trainer há 10 anos, especialista em hipertrofia e força. Atendimento presencial e online.',
      cref: '012345-G/SP',
      specialties: ['chest', 'back_lats', 'quads'],
    })
    .onConflictDoUpdate({
      target: coachProfiles.userId,
      set: {
        slug: COACH_SLUG,
        bio: 'Personal trainer há 10 anos, especialista em hipertrofia e força. Atendimento presencial e online.',
        cref: '012345-G/SP',
        specialties: ['chest', 'back_lats', 'quads'],
        updatedAt: new Date(),
      },
    });

  return coachUser;
}

async function seedAthlete(coachId: string, spec: AthleteSpec) {
  const athleteUser = await upsertUser(spec.email, spec.displayName);

  await db
    .insert(athleteProfiles)
    .values({
      userId: athleteUser.id,
      goal: spec.goal,
      experienceLevel: spec.experienceLevel,
      restrictions: spec.restrictions,
      onboardingCompleted: true,
    })
    .onConflictDoUpdate({
      target: athleteProfiles.userId,
      set: {
        goal: spec.goal,
        experienceLevel: spec.experienceLevel,
        restrictions: spec.restrictions,
        updatedAt: new Date(),
      },
    });

  await db
    .insert(coachAthleteRelations)
    .values({ coachId, athleteId: athleteUser.id, status: spec.relationStatus })
    .onConflictDoUpdate({
      target: [coachAthleteRelations.coachId, coachAthleteRelations.athleteId],
      set: { status: spec.relationStatus, terminatedAt: null },
    });

  return athleteUser;
}

async function seedPendingInvite(coachId: string) {
  const [existing] = await db
    .select({ id: athleteInvites.id })
    .from(athleteInvites)
    .where(
      and(
        eq(athleteInvites.coachId, coachId),
        eq(athleteInvites.email, PENDING_INVITE_EMAIL),
        isNull(athleteInvites.acceptedAt),
      ),
    )
    .limit(1);

  if (existing) {
    return;
  }

  const token = randomUUID();

  await db.insert(athleteInvites).values({
    coachId,
    tokenHash: hashToken(token),
    email: PENDING_INVITE_EMAIL,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });
}

async function seedTemplate(coachId: string, spec: TemplateSpec, exerciseIdByName: Map<string, string>) {
  const days = spec.days.map((day) => buildDay(exerciseIdByName, day));

  const [existing] = await db
    .select({ id: planTemplates.id })
    .from(planTemplates)
    .where(
      and(
        eq(planTemplates.coachId, coachId),
        eq(planTemplates.name, spec.name),
        isNull(planTemplates.deletedAt),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .update(planTemplates)
      .set({
        weeks: spec.weeks,
        targetLevel: spec.targetLevel,
        targetGoal: spec.targetGoal,
        description: spec.description,
        days,
        updatedAt: new Date(),
      })
      .where(eq(planTemplates.id, existing.id));

    return { id: existing.id, days };
  }

  const [created] = await db
    .insert(planTemplates)
    .values({
      coachId,
      name: spec.name,
      weeks: spec.weeks,
      targetLevel: spec.targetLevel,
      targetGoal: spec.targetGoal,
      description: spec.description,
      days,
    })
    .returning({ id: planTemplates.id });

  return { id: created!.id, days };
}

async function seedAssignedPlan(
  coachId: string,
  athleteId: string,
  template: TemplateSpec,
  templateId: string,
  days: PlanDay[],
  startDate: Date,
) {
  const weekConfigs = buildWeekConfigs(template.weeks);
  const startDateStr = startDate.toISOString().slice(0, 10);

  const [existingPlan] = await db
    .select({ id: assignedPlans.id })
    .from(assignedPlans)
    .where(and(eq(assignedPlans.athleteId, athleteId), isNull(assignedPlans.deletedAt)))
    .limit(1);

  if (existingPlan) {
    await db
      .update(assignedPlans)
      .set({
        coachId,
        templateId,
        name: template.name,
        weeks: template.weeks,
        days,
        weekConfigs,
        updatedAt: new Date(),
      })
      .where(eq(assignedPlans.id, existingPlan.id));

    return;
  }

  await db.insert(assignedPlans).values({
    athleteId,
    coachId,
    templateId,
    name: template.name,
    weeks: template.weeks,
    startDate: startDateStr,
    status: 'active',
    days,
    weekConfigs,
    coachNotes: 'Ficha de demonstração. Ajuste a carga conforme sua evolução real.',
  });
}

type HistoryResult = { sessionCount: number; setCount: number };

async function seedHistory(
  athleteId: string,
  template: TemplateSpec,
  days: PlanDay[],
  spec: AthleteSpec,
): Promise<HistoryResult> {
  const history = spec.history;

  if (!history) {
    return { sessionCount: 0, setCount: 0 };
  }

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(sessions)
    .where(eq(sessions.athleteId, athleteId));
  const existingTotal = countRow?.total ?? 0;

  if (existingTotal > 0) {
    return { sessionCount: existingTotal, setCount: 0 };
  }

  const frequency = template.days.length === 1 ? 3 : template.days.length === 2 ? 4 : template.days.length;
  const offsets = WEEK_OFFSETS[frequency] ?? [0];
  const rng = mulberry32(seedFromString(spec.email));
  const programStart = new Date();
  programStart.setDate(programStart.getDate() - history.weeksCount * 7);
  programStart.setHours(0, 0, 0, 0);

  let sessionCount = 0;
  let setCount = 0;

  for (let week = 1; week <= history.weeksCount; week += 1) {
    if (week === history.skipWeek) {
      continue;
    }

    const isFailWeek = week === history.failWeek;
    const bodyweightKg =
      Math.round(
        (history.startBodyweightKg + history.bodyweightWeeklyDeltaKg * (week - 1) + (rng() - 0.5)) * 10,
      ) / 10;

    for (let sessionIndex = 0; sessionIndex < offsets.length; sessionIndex += 1) {
      const day = days[sessionIndex % days.length]!;
      const dayOffset = offsets[sessionIndex]!;
      const startedAt = new Date(programStart);
      startedAt.setDate(startedAt.getDate() + (week - 1) * 7 + dayOffset);
      startedAt.setHours(18 + Math.floor(rng() * 2), Math.floor(rng() * 60), 0, 0);

      const endedAt = new Date(startedAt);
      endedAt.setMinutes(endedAt.getMinutes() + 55 + Math.floor(rng() * 25));

      const [session] = await db
        .insert(sessions)
        .values({
          athleteId,
          assignedPlanId: null,
          planDayId: day.id,
          startedAt,
          endedAt,
          bodyweightKg,
          perceivedFatigue: isFailWeek ? 8 + Math.round(rng()) : 4 + Math.round(rng() * 3),
        })
        .returning({ id: sessions.id });

      sessionCount += 1;
      let setTimestamp = new Date(startedAt);

      for (const exercise of day.exercises) {
        const exerciseName = exerciseNameById.get(exercise.exerciseId) ?? '';
        const weight = workingWeight(exerciseName, week - 1, spec.experienceLevel, spec.goal, isFailWeek);

        for (let setIndex = 0; setIndex < exercise.targetSets; setIndex += 1) {
          const repsRange = exercise.repRangeMax - exercise.repRangeMin;
          const reps = isFailWeek
            ? Math.max(1, exercise.repRangeMin - 1)
            : exercise.repRangeMin + Math.round(rng() * repsRange);
          const rir = Math.max(
            0,
            Math.min(10, exercise.targetRir + Math.round((rng() - 0.5) * 2) + (isFailWeek ? 1 : 0)),
          );

          setTimestamp = new Date(setTimestamp.getTime() + (exercise.restSeconds + 30) * 1000);

          const [setLog] = await db
            .insert(setLogs)
            .values({
              sessionId: session!.id,
              exerciseId: exercise.exerciseId,
              planExerciseId: exercise.id,
              assignedPlanId: null,
              setIndex,
              type: 'working',
              weight,
              reps,
              rir,
              completedAt: setTimestamp,
            })
            .returning();

          await db.insert(loadHistoryEntries).values({
            athleteId,
            exerciseId: exercise.exerciseId,
            sessionId: session!.id,
            setLogId: setLog!.id,
            weight: setLog!.weight,
            reps: setLog!.reps,
            rir: setLog!.rir,
            setType: setLog!.type,
            performedAt: setLog!.completedAt,
          });

          setCount += 1;
        }
      }
    }
  }

  return { sessionCount, setCount };
}

const exerciseNameById = new Map<string, string>();

const MEASUREMENT_INTERVAL_WEEKS = 4;

/**
 * Circumferences track bodyweight rather than being drawn independently, so the
 * series a coach opens in the panel reads like one body over time instead of ten
 * unrelated numbers.
 */
function measurementFor(spec: AthleteSpec, weightKg: number, rng: () => number) {
  const scale = weightKg / 80;
  const jitter = (spread: number) => (rng() - 0.5) * spread;
  const bodyFatBase = spec.goal === 'cutting' ? 19 : spec.goal === 'strength' ? 14 : 16;

  return {
    weightKg: Number(weightKg.toFixed(1)),
    bodyFatPercent: Number(
      (bodyFatBase * (weightKg / spec.history!.startBodyweightKg) + jitter(0.6)).toFixed(1),
    ),
    chestCm: Number((100 * scale + jitter(1.5)).toFixed(1)),
    waistCm: Number((82 * scale + jitter(1.2)).toFixed(1)),
    hipCm: Number((98 * scale + jitter(1.2)).toFixed(1)),
    rightArmCm: Number((36 * scale + jitter(0.8)).toFixed(1)),
    leftArmCm: Number((35.5 * scale + jitter(0.8)).toFixed(1)),
    rightThighCm: Number((58 * scale + jitter(1)).toFixed(1)),
    leftThighCm: Number((57.5 * scale + jitter(1)).toFixed(1)),
    calfCm: Number((38 * scale + jitter(0.6)).toFixed(1)),
  };
}

async function seedMeasurements(coachId: string, athleteId: string, spec: AthleteSpec): Promise<number> {
  const history = spec.history;

  if (!history) {
    return 0;
  }

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(bodyMeasurements)
    .where(eq(bodyMeasurements.athleteId, athleteId));

  if ((countRow?.total ?? 0) > 0) {
    return countRow!.total;
  }

  const rng = mulberry32(seedFromString(`${spec.email}:measurements`));
  const rows = [];

  for (let week = 0; week <= history.weeksCount; week += MEASUREMENT_INTERVAL_WEEKS) {
    const measuredAt = new Date();
    measuredAt.setDate(measuredAt.getDate() - (history.weeksCount - week) * 7);
    measuredAt.setHours(7, 0, 0, 0);

    const weightKg = history.startBodyweightKg + history.bodyweightWeeklyDeltaKg * week;

    rows.push({
      athleteId,
      recordedBy: coachId,
      measuredAt,
      notes: week === 0 ? 'Avaliação inicial.' : null,
      ...measurementFor(spec, weightKg, rng),
    });
  }

  await db.insert(bodyMeasurements).values(rows);

  return rows.length;
}

async function main() {
  const exerciseIdByName = await resolveExerciseIds();

  for (const [name, id] of exerciseIdByName) {
    exerciseNameById.set(id, name);
  }

  const coachUser = await seedCoach();
  await seedPendingInvite(coachUser.id);

  const templateResults = new Map<TemplateSpec['key'], { id: string; days: PlanDay[] }>();

  for (const template of TEMPLATES) {
    templateResults.set(template.key, await seedTemplate(coachUser.id, template, exerciseIdByName));
  }

  const { linked: demosLinked } = await linkPlatformDemos(db);

  const summaries: {
    spec: AthleteSpec;
    sessionCount: number;
    setCount: number;
    measurementCount: number;
  }[] = [];

  const athletes: AthleteSpec[] = SINGLE_ATHLETE
    ? [{ ...ATHLETES[0]!, email: SINGLE_ATHLETE[0]!, displayName: SINGLE_ATHLETE[1] ?? SINGLE_ATHLETE[0]! }]
    : ATHLETES;

  for (const spec of athletes) {
    const athleteUser = await seedAthlete(coachUser.id, spec);

    if (spec.templateKey) {
      const template = TEMPLATES.find((item) => item.key === spec.templateKey)!;
      const resolved = templateResults.get(spec.templateKey)!;
      const startDate = new Date();

      if (spec.history) {
        startDate.setDate(startDate.getDate() - spec.history.weeksCount * 7);
      }

      await seedAssignedPlan(coachUser.id, athleteUser.id, template, resolved.id, resolved.days, startDate);

      const result = await seedHistory(athleteUser.id, template, resolved.days, spec);
      const measurementCount = await seedMeasurements(coachUser.id, athleteUser.id, spec);
      summaries.push({
        spec,
        sessionCount: result.sessionCount,
        setCount: result.setCount,
        measurementCount,
      });
    } else {
      summaries.push({ spec, sessionCount: 0, setCount: 0, measurementCount: 0 });
    }
  }

  await client.end();

  console.log('Demo data ready.');
  console.log(`  panel:   ${PANEL_URL}`);
  console.log(`  coach:   ${COACH_EMAIL} / ${PASSWORD}`);
  console.log('  athletes:');

  for (const { spec, sessionCount, measurementCount } of summaries) {
    const planLabel = spec.templateKey
      ? TEMPLATES.find((t) => t.key === spec.templateKey)!.name
      : 'sem plano';
    console.log(
      `    ${spec.email} / ${PASSWORD} — ${spec.displayName}, ${spec.relationStatus}, ${planLabel}, ${sessionCount} sessões, ${measurementCount} medidas`,
    );
  }

  console.log(`  pending invite: ${PENDING_INVITE_EMAIL}`);
  console.log(`  templates: ${TEMPLATES.map((t) => t.name).join(' | ')}`);
  console.log(`  video demos linked: ${demosLinked}`);
}

main().catch(async (error: unknown) => {
  console.error(error);
  await client.end();
  process.exit(1);
});
