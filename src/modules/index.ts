import type { FastifyInstance } from 'fastify';
import { assignmentsRoutes } from './assignments/route.js';
import { athletesRoutes } from './athletes/route.js';
import { authRoutes } from './auth/route.js';
import { coachesRoutes } from './coaches/route.js';
import { dietsRoutes } from './diets/route.js';
import { exercisesRoutes } from './exercises/route.js';
import { leadsRoutes } from './leads/route.js';
import { measurementsRoutes } from './measurements/route.js';
import { notificationsRoutes } from './notifications/route.js';
import { planTemplatesRoutes } from './plan-templates/route.js';
import { sessionsRoutes } from './sessions/route.js';
import { videosRoutes } from './videos/route.js';

export async function registerModules(app: FastifyInstance) {
  await app.register(authRoutes);
  await app.register(coachesRoutes);
  await app.register(athletesRoutes);
  await app.register(exercisesRoutes);
  await app.register(planTemplatesRoutes);
  await app.register(assignmentsRoutes);
  await app.register(sessionsRoutes);
  await app.register(videosRoutes);
  await app.register(measurementsRoutes);
  await app.register(dietsRoutes);
  await app.register(notificationsRoutes);
  await app.register(leadsRoutes);
}
