import type { FastifyInstance } from 'fastify';
import { authRoutes } from './auth/route.js';

export async function registerModules(app: FastifyInstance) {
  await app.register(authRoutes);
}
