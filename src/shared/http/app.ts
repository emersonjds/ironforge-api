import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyError, type FastifyRequest, type FastifyServerOptions } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { registerModules } from '../../modules/index.js';
import type { Env } from '../config/env.js';
import type { Database } from '../db/client.js';
import { AppError } from './errors.js';

export type AppDeps = { env: Env; db: Database; logStream?: { write: (line: string) => void } };

declare module 'fastify' {
  interface FastifyInstance {
    db: Database;
    env: Env;
  }
}

const JWT_ISSUER = 'ironforge-api';
const JWT_AUDIENCE = 'ironforge-clients';

/**
 * Driver errors carry `.query` and `.parameters`, and pino's default `err`
 * serializer copies every own property — which puts pix keys, password hashes
 * and body weights straight into the log sink.
 */
export function serializeError(error: Error) {
  const err = error as FastifyError;

  return {
    type: err.name,
    message: err.message,
    code: err.code ?? '',
    statusCode: err.statusCode ?? 0,
    stack: err.stack ?? '',
  };
}

/**
 * Logs the route pattern, not the raw URL: path params such as the invite
 * token in `/invites/:token` are bearer secrets.
 */
export const serializeRequest = (request: FastifyRequest) => ({
  method: request.method,
  url: request.routeOptions.url ?? request.url.replace(/[A-Za-z0-9_-]{32,}/g, ':redacted'),
  hostname: request.hostname,
  remoteAddress: request.ip,
});

export async function buildApp({ env, db, logStream }: AppDeps) {
  const options: FastifyServerOptions = {
    trustProxy: env.TRUSTED_PROXIES === '' ? false : env.TRUSTED_PROXIES,
    logger:
      env.NODE_ENV === 'test' && !logStream
        ? false
        : {
            level: env.LOG_LEVEL,
            serializers: { err: serializeError, req: serializeRequest },
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                '*.password',
                '*.newPassword',
                '*.token',
                '*.accessToken',
                '*.refreshToken',
                '*.inviteToken',
              ],
              censor: '[redacted]',
            },
            transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined,
            stream: logStream,
          },
  };

  const app = Fastify(options).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.decorate('db', db);
  app.decorate('env', env);

  await app.register(helmet);
  // Em desenvolvimento a origem é qualquer uma: a porta do painel muda sozinha
  // quando a 3000 está ocupada, e ficar reeditando a lista para descobrir isso
  // custa mais do que protege numa máquina local. Fora de desenvolvimento a
  // lista é obrigatória — aberto ali deixaria qualquer site disparar chamada
  // autenticada em nome do personal.
  // O default do plugin é GET/HEAD/POST: sem esta lista o preflight de DELETE e
  // PATCH volta sem o método, e o navegador barra a chamada antes de ela sair.
  await app.register(cors, {
    origin: env.NODE_ENV === 'development' ? true : env.CORS_ORIGINS.length > 0 && env.CORS_ORIGINS,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'],
  });
  await app.register(rateLimit, {
    max: env.NODE_ENV === 'test' ? Number.MAX_SAFE_INTEGER : 200,
    timeWindow: '1 minute',
    // Runs after each route's own auth hook so an authenticated caller is throttled by
    // token identity, not by the shared edge IP many callers can sit behind.
    hook: 'preHandler',
    keyGenerator: (request) => request.user?.sub ?? request.ip,
  });
  await app.register(jwt, {
    secret: env.JWT_SECRET,
    sign: { expiresIn: env.ACCESS_TOKEN_TTL, iss: JWT_ISSUER, aud: JWT_AUDIENCE },
    verify: {
      algorithms: ['HS256'],
      requiredClaims: ['exp'],
      allowedIss: JWT_ISSUER,
      allowedAud: JWT_AUDIENCE,
    },
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'IronForge API',
        description: [
          'Backend serving both IronForge clients: the coach web panel and the athlete mobile app.',
          '',
          'Get a token from `POST /auth/register` or `POST /auth/login`, then click **Authorize** and paste the token alone, without the `Bearer ` prefix.',
          '',
          'A resource that belongs to another tenant responds `404`, never `403` — this is a deliberate security decision, not a bug.',
        ].join('\n'),
        version: '0.1.0',
      },
      servers: [{ url: `http://localhost:${env.PORT}` }],
      tags: [
        {
          name: 'auth',
          description:
            'Registration, login and token lifecycle. Shared by the coach panel and the athlete app.',
        },
        {
          name: 'coaches',
          description:
            "The coach's own profile and public page. Coach panel only, except the public-by-slug lookup.",
        },
        {
          name: 'athletes',
          description: "A coach's roster and athlete invites, plus the athlete's own coach payment details.",
        },
        {
          name: 'exercises',
          description:
            'The exercise catalog, global and coach-owned. Shared by the coach panel and the athlete app.',
        },
        {
          name: 'plan-templates',
          description: 'Reusable training plan templates authored by a coach. Coach panel only.',
        },
        {
          name: 'assignments',
          description:
            'Plan templates assigned to athletes as frozen snapshots. Shared: coaches manage them, athletes read their own.',
        },
        {
          name: 'sessions',
          description:
            "Training sessions, logged sets, and load history. Primarily the athlete app; coaches read their athletes' data.",
        },
        { name: 'videos', description: 'Exercise demo videos and uploads. Coach panel only.' },
        { name: 'leads', description: 'Landing page lead capture with LGPD consent. Public, no auth.' },
        {
          name: 'diets',
          description:
            'Free-text diet templates assigned to athletes as frozen snapshots. Coaches write them, athletes read their own.',
        },
        {
          name: 'notifications',
          description: "The coach panel's notification feed, fed by athlete activity. Coach panel only.",
        },
      ],
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  if (env.NODE_ENV !== 'production') {
    await app.register(swaggerUi, {
      routePrefix: '/docs',
      uiConfig: {
        persistAuthorization: true,
        displayRequestDuration: true,
        docExpansion: 'list',
        filter: true,
      },
    });
  }

  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Resource not found.' } }),
  );

  app.setErrorHandler((error, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply.status(422).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request payload is invalid.',
          details: { issues: error.validation },
        },
      });
    }

    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: { code: error.code, message: error.message, details: error.details ?? {} },
      });
    }

    const fastifyError = error as FastifyError;

    if (fastifyError.statusCode && fastifyError.statusCode < 500) {
      return reply.status(fastifyError.statusCode).send({
        error: {
          code: fastifyError.code ?? 'REQUEST_ERROR',
          message: fastifyError.message,
          details: {},
        },
      });
    }

    request.log.error(
      {
        err: {
          name: fastifyError.name,
          message: fastifyError.message,
          stack: fastifyError.stack,
          code: fastifyError.code,
        },
      },
      'unhandled error',
    );

    return reply.status(500).send({
      error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.', details: {} },
    });
  });

  app.get('/health', { schema: { hide: true } }, async () => ({ status: 'ok' }));

  await registerModules(app);

  return app;
}
