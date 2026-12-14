import { z } from 'zod';

const baseUrl = process.env.SMOKE_API_URL;
const coachEmail = process.env.SMOKE_COACH_EMAIL;
const athleteEmail = process.env.SMOKE_ATHLETE_EMAIL;
const password = process.env.SMOKE_PASSWORD;

if (!baseUrl || !coachEmail || !athleteEmail || !password) {
  console.log(
    'FAIL env 0 SMOKE_API_URL, SMOKE_COACH_EMAIL, SMOKE_ATHLETE_EMAIL and SMOKE_PASSWORD are required',
  );
  process.exit(1);
}

const idSchema = z.object({ id: z.string() });
const userSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  coachId: z.string().nullable(),
  athleteId: z.string().nullable(),
});
const authSchema = z.object({ accessToken: z.string(), refreshToken: z.string(), user: userSchema });
const planExerciseSchema = z.object({ id: z.string(), exerciseId: z.string() });
const planDaySchema = z.object({
  id: z.string(),
  name: z.string(),
  targetDaysOfWeek: z.array(z.number()),
  exercises: z.array(planExerciseSchema),
});
const assignmentSchema = z.object({ id: z.string(), name: z.string(), days: z.array(planDaySchema) });
const pageOf = <Item extends z.ZodType>(item: Item) => z.object({ items: z.array(item), total: z.number() });
const sessionSchema = z.object({ id: z.string(), endedAt: z.string().nullable() });
const setSchema = z.object({ id: z.string(), weight: z.number(), reps: z.number() });
const loadEntrySchema = z.object({ sessionId: z.string(), exerciseId: z.string() });
const athleteSchema = z.object({ id: z.string(), email: z.string(), displayName: z.string() });
const exerciseSchema = z.object({
  id: z.string(),
  name: z.string(),
  primaryMuscle: z.string(),
  equipment: z.string(),
  movementPattern: z.string(),
  baseExerciseId: z.string().nullable(),
});
const videoSchema = z.object({ id: z.string(), title: z.string() });
const notificationSchema = z.object({ id: z.string(), sessionId: z.string().nullable() });

let failureCount = 0;

const shortReason = (body: unknown): string => {
  const parsed = z.object({ message: z.string() }).safeParse(body);
  const text = parsed.success ? parsed.data.message : JSON.stringify(body);
  return (text ?? '').slice(0, 120);
};

const fail = (name: string, status: number, reason: string): undefined => {
  failureCount += 1;
  console.log(`FAIL ${name} ${status} ${reason}`);
  return undefined;
};

type StepOptions<Schema extends z.ZodType> = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  token?: string;
  body?: unknown;
  expect?: number;
  schema: Schema;
  check?: (data: z.infer<Schema>) => string | undefined;
};

const step = async <Schema extends z.ZodType>(
  name: string,
  path: string,
  options: StepOptions<Schema>,
): Promise<z.infer<Schema> | undefined> => {
  const { method = 'GET', token, body, expect = 200, schema, check } = options;
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const payload: unknown = text ? JSON.parse(text) : null;
    if (response.status !== expect) return fail(name, response.status, shortReason(payload));
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(name, response.status, `schema ${issue?.path.join('.')} ${issue?.message}`);
    }
    const data: z.infer<Schema> = parsed.data;
    const problem = check?.(data);
    if (problem) return fail(name, response.status, problem);
    console.log(`PASS ${name}`);
    return data;
  } catch (error) {
    return fail(name, 0, error instanceof Error ? error.message : String(error));
  }
};

const skip = (name: string, reason: string) => console.log(`SKIP ${name} ${reason}`);
const now = () => new Date().toISOString();
const today = now().slice(0, 10);

const cleanups: Array<() => Promise<unknown>> = [];
const logouts: Array<() => Promise<unknown>> = [];

const runAthlete = async () => {
  const login = await step('athlete login', '/auth/login', {
    method: 'POST',
    body: { email: athleteEmail, password },
    schema: authSchema,
    check: (data) => (data.user.athleteId ? undefined : 'user has no athleteId'),
  });
  if (!login) return undefined;

  await step('athlete /auth/me', '/auth/me', {
    token: login.accessToken,
    schema: userSchema,
    check: (data) => (data.id === login.user.id ? undefined : 'me differs from login user'),
  });

  const refreshed = await step('athlete refresh token', '/auth/refresh', {
    method: 'POST',
    body: { refreshToken: login.refreshToken },
    schema: authSchema,
  });
  const athlete = refreshed ?? login;
  const token = athlete.accessToken;
  logouts.push(() =>
    step('athlete logout', '/auth/logout', {
      method: 'POST',
      token,
      body: { refreshToken: athlete.refreshToken },
      expect: 204,
      schema: z.null(),
    }),
  );

  const assignments = await step('athlete active plan', '/assignments?status=active', {
    token,
    schema: pageOf(assignmentSchema),
    check: (data) => (data.items.length > 0 ? undefined : 'no active assignment'),
  });
  const plan = assignments?.items[0];
  const weekday = new Date().getDay();
  const day = plan?.days.find((planDay) => planDay.targetDaysOfWeek.includes(weekday)) ?? plan?.days[0];
  const planExercise = day?.exercises[0];
  if (plan && !planExercise) fail('athlete plan of today', 0, 'plan day has no exercise');
  if (!planExercise) return { user: athlete.user, token, exerciseId: undefined };
  console.log(`PASS athlete plan of today (${day?.name})`);
  const exerciseId = planExercise.exerciseId;

  await step('athlete exercise demos', `/exercises/${exerciseId}/demos`, {
    token,
    schema: z.array(z.object({ videoId: z.string(), title: z.string() })),
    check: (data) => (data.length > 0 ? undefined : 'no demo for plan exercise'),
  });

  const session = await step('athlete start session', '/sessions', {
    method: 'POST',
    token,
    expect: 201,
    body: { assignedPlanId: plan?.id, planDayId: day?.id, startedAt: now() },
    schema: sessionSchema,
  });
  if (!session) return { user: athlete.user, token, exerciseId };

  const setBody = (setIndex: number) => ({
    exerciseId,
    setIndex,
    type: 'working',
    weight: 20,
    reps: 10,
    completedAt: now(),
    planExerciseId: planExercise.id,
    assignedPlanId: plan?.id,
    notes: 'smoke',
  });
  const firstSet = await step('athlete log set', `/sessions/${session.id}/sets`, {
    method: 'POST',
    token,
    expect: 201,
    body: setBody(0),
    schema: setSchema,
  });
  if (firstSet) {
    await step('athlete edit set', `/sets/${firstSet.id}`, {
      method: 'PATCH',
      token,
      body: { weight: 22.5 },
      schema: setSchema,
      check: (data) => (data.weight === 22.5 ? undefined : `weight ${data.weight}`),
    });
    await step('athlete delete set', `/sets/${firstSet.id}`, {
      method: 'DELETE',
      token,
      expect: 204,
      schema: z.null(),
    });
  }
  const secondSet = await step('athlete log another set', `/sessions/${session.id}/sets`, {
    method: 'POST',
    token,
    expect: 201,
    body: setBody(1),
    schema: setSchema,
  });
  if (secondSet) {
    cleanups.push(() =>
      step('cleanup athlete set', `/sets/${secondSet.id}`, {
        method: 'DELETE',
        token,
        expect: 204,
        schema: z.null(),
      }),
    );
  }

  await step('athlete finish partial session', `/sessions/${session.id}`, {
    method: 'PATCH',
    token,
    body: { endedAt: now(), notes: 'smoke test' },
    schema: sessionSchema,
    check: (data) => (data.endedAt ? undefined : 'endedAt still null'),
  });
  await step('athlete session history', '/sessions?limit=10', {
    token,
    schema: pageOf(idSchema),
    check: (data) => (data.items.some((item) => item.id === session.id) ? undefined : 'session missing'),
  });
  await step('athlete load history', `/load-history?exerciseId=${exerciseId}`, {
    token,
    schema: z.array(loadEntrySchema),
    check: (data) =>
      data.some((entry) => entry.sessionId === session.id) ? undefined : 'logged set missing from history',
  });
  await step('athlete measurements', '/athletes/me/measurements', { token, schema: z.array(idSchema) });
  skip('athlete notifications', 'GET /notifications is coach-only, no athlete route');
  await step('athlete coach link', '/athletes/me/coach-payment', {
    token,
    schema: z.object({ coachDisplayName: z.string() }),
  });
  return { user: athlete.user, token, exerciseId, sessionId: session.id };
};

const runCoach = async (athleteRun: Awaited<ReturnType<typeof runAthlete>>) => {
  const login = await step('coach login', '/auth/login', {
    method: 'POST',
    body: { email: coachEmail, password },
    schema: authSchema,
    check: (data) => (data.user.coachId ? undefined : 'user has no coachId'),
  });
  if (!login) return;
  const token = login.accessToken;
  logouts.push(() =>
    step('coach logout', '/auth/logout', {
      method: 'POST',
      token,
      body: { refreshToken: login.refreshToken },
      expect: 204,
      schema: z.null(),
    }),
  );

  const coach = await step('coach profile', '/coaches/me', { token, schema: z.object({ slug: z.string() }) });
  if (coach) {
    await step('coach public link', `/coaches/by-slug/${coach.slug}`, {
      schema: z.object({ displayName: z.string() }),
    });
  }

  const firstPage = await step('coach athletes page 1', '/athletes?limit=1&offset=0', {
    token,
    schema: pageOf(athleteSchema),
    check: (data) => (data.items.length === 1 ? undefined : `items ${data.items.length}`),
  });
  if (firstPage && firstPage.total > 1) {
    await step('coach athletes page 2', '/athletes?limit=1&offset=1', {
      token,
      schema: pageOf(athleteSchema),
      check: (data) => (data.items[0]?.id !== firstPage.items[0]?.id ? undefined : 'page 2 repeats page 1'),
    });
  }
  const searchTerm = athleteRun?.user.displayName.slice(0, 4) ?? 'a';
  const search = await step('coach athletes search', `/athletes?q=${encodeURIComponent(searchTerm)}`, {
    token,
    schema: pageOf(athleteSchema),
    check: (data) => (data.items.length > 0 ? undefined : `no match for ${searchTerm}`),
  });
  const athleteId =
    search?.items.find((item) => item.email === athleteEmail)?.id ?? athleteRun?.user.athleteId ?? undefined;
  if (athleteId) {
    await step('coach athlete profile', `/athletes/${athleteId}`, { token, schema: athleteSchema });
    await step('coach athlete progress', `/load-history/summary?athleteId=${athleteId}&weeks=8`, {
      token,
      schema: z.unknown(),
    });
    await step('coach athlete measurements', `/athletes/${athleteId}/measurements`, {
      token,
      schema: z.array(idSchema),
    });
  }

  await step('coach plan templates', '/plan-templates?limit=20', { token, schema: pageOf(idSchema) });

  await step('coach exercises mine', '/exercises?owner=mine&limit=20', {
    token,
    schema: pageOf(exerciseSchema),
  });
  const catalog = await step('coach exercises catalog', '/exercises?owner=catalog&limit=20', {
    token,
    schema: pageOf(exerciseSchema),
    check: (data) => (data.items.length > 0 ? undefined : 'empty catalog'),
  });
  const base =
    catalog?.items.find((item) => item.id === athleteRun?.exerciseId) ??
    catalog?.items.find((item) => item.baseExerciseId === null);
  if (base) {
    await step('coach exercises by baseExerciseId', `/exercises?baseExerciseId=${base.id}`, {
      token,
      schema: pageOf(exerciseSchema),
      check: (data) =>
        data.items.every((item) => item.baseExerciseId === base.id || item.id === base.id)
          ? undefined
          : 'unrelated exercise in result',
    });
    const variation = await step('coach create exercise variation', '/exercises', {
      method: 'POST',
      token,
      expect: 201,
      body: {
        name: `Smoke ${base.name} ${Date.now()}`,
        primaryMuscle: base.primaryMuscle,
        equipment: base.equipment,
        movementPattern: base.movementPattern,
        baseExerciseId: base.id,
        variationType: 'smoke',
      },
      schema: exerciseSchema,
    });
    if (variation) {
      cleanups.push(() =>
        step('cleanup exercise variation', `/exercises/${variation.id}`, {
          method: 'DELETE',
          token,
          expect: 204,
          schema: z.null(),
        }),
      );
    }

    const template = await step('coach create template', '/plan-templates', {
      method: 'POST',
      token,
      expect: 201,
      body: {
        name: `Smoke template ${Date.now()}`,
        weeks: 1,
        days: [
          {
            slotLabel: 'A',
            slotIndex: 0,
            name: 'Smoke A',
            exercises: [
              {
                exerciseId: base.id,
                order: 0,
                targetSets: 3,
                repRangeMin: 8,
                repRangeMax: 12,
                restSeconds: 90,
                targetRir: 2,
              },
            ],
          },
        ],
      },
      schema: idSchema,
    });
    if (template) {
      cleanups.push(() =>
        step('cleanup template', `/plan-templates/${template.id}`, {
          method: 'DELETE',
          token,
          expect: 204,
          schema: z.null(),
        }),
      );
      if (athleteId) {
        const assignment = await step('coach assign template', `/plan-templates/${template.id}/assign`, {
          method: 'POST',
          token,
          expect: 201,
          body: { athleteId, startDate: today },
          schema: idSchema,
        });
        if (assignment) {
          cleanups.unshift(() =>
            step('cleanup assignment', `/assignments/${assignment.id}`, {
              method: 'DELETE',
              token,
              expect: 204,
              schema: z.null(),
            }),
          );
        }
      }
    }
  }

  const videoTitles: string[] = [];
  for (let offset = 0; ; offset += 200) {
    const page = await step(
      `coach videos catalog offset ${offset}`,
      `/videos?owner=catalog&limit=200&offset=${offset}`,
      {
        token,
        schema: pageOf(videoSchema),
      },
    );
    if (!page) break;
    videoTitles.push(...page.items.map((video) => video.title));
    if (offset + 200 >= page.total) break;
  }
  const englishTitles = videoTitles.filter((title) => /how to/i.test(title));
  if (englishTitles.length > 0) {
    fail('coach videos titles pt-BR', 200, `${englishTitles.length} english: ${englishTitles[0]}`);
  } else {
    console.log(`PASS coach videos titles pt-BR (${videoTitles.length})`);
  }

  await step('coach diets', '/diet-templates?limit=20', { token, schema: pageOf(idSchema) });
  const notifications = await step('coach notifications', '/notifications?limit=50', {
    token,
    schema: pageOf(notificationSchema),
  });
  const smokeNotification = notifications?.items.find((item) => item.sessionId === athleteRun?.sessionId);
  if (smokeNotification) {
    cleanups.push(() =>
      step('cleanup mark notification read', '/notifications/read', {
        method: 'POST',
        token,
        body: { ids: [smokeNotification.id] },
        schema: z.unknown(),
      }),
    );
  }
  await step('coach invites', '/athletes/invites', { token, schema: z.array(idSchema) });
};

try {
  const athleteRun = await runAthlete();
  await runCoach(athleteRun);
} finally {
  for (const cleanup of [...cleanups, ...logouts]) await cleanup();
}

process.exit(failureCount > 0 ? 1 : 0);
