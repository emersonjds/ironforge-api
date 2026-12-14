import type { FastifyInstance, FastifyRequest } from 'fastify';

const AUTH_RATE_LIMIT_WINDOW = '1 minute';
const MAX_ATTEMPTS_PER_CALLER = 20;
const MAX_ATTEMPTS_PER_TARGET_EMAIL = 10;

function emailRateLimitKey(request: FastifyRequest): string {
  const body = request.body as { email?: unknown } | undefined;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : undefined;

  return email ? `email:${email}` : `ip:${request.ip}`;
}

function limiterMax(app: FastifyInstance, max: number): number {
  return app.env.NODE_ENV === 'test' ? Number.MAX_SAFE_INTEGER : max;
}

/**
 * Two independent limiters: one keyed by caller IP, one keyed by the targeted email.
 * A single combined key would let an attacker spread a credential-stuffing run against
 * one account across many source IPs and stay under a per-IP-only limit.
 */
export function credentialRateLimiters(app: FastifyInstance) {
  return [
    app.rateLimit({ max: limiterMax(app, MAX_ATTEMPTS_PER_CALLER), timeWindow: AUTH_RATE_LIMIT_WINDOW }),
    app.rateLimit({
      max: limiterMax(app, MAX_ATTEMPTS_PER_TARGET_EMAIL),
      timeWindow: AUTH_RATE_LIMIT_WINDOW,
      keyGenerator: emailRateLimitKey,
    }),
  ];
}

export function callerRateLimiter(app: FastifyInstance) {
  return [
    app.rateLimit({ max: limiterMax(app, MAX_ATTEMPTS_PER_CALLER), timeWindow: AUTH_RATE_LIMIT_WINDOW }),
  ];
}
