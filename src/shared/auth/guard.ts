import type { FastifyReply, FastifyRequest } from 'fastify';
import { ForbiddenError, UnauthorizedError } from '../http/errors.js';

export type AuthenticatedUser = {
  sub: string;
  email: string;
  coachId?: string;
  athleteId?: string;
};

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AuthenticatedUser;
    user: AuthenticatedUser;
  }
}

export async function authenticate(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  try {
    await request.jwtVerify();
  } catch {
    throw new UnauthorizedError();
  }
}

export function requireCoach(request: FastifyRequest): string {
  const { coachId } = request.user;

  if (!coachId) {
    throw new ForbiddenError('COACH_PROFILE_REQUIRED', 'This endpoint requires a coach profile.');
  }

  return coachId;
}

export function requireAthlete(request: FastifyRequest): string {
  const { athleteId } = request.user;

  if (!athleteId) {
    throw new ForbiddenError(
      'ATHLETE_PROFILE_REQUIRED',
      'This endpoint requires an athlete profile.',
    );
  }

  return athleteId;
}
