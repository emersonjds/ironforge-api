export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://ironforge:ironforge@localhost:5432/ironforge_test';

export const TEST_ENV = {
  NODE_ENV: 'test',
  PORT: '3333',
  HOST: '127.0.0.1',
  LOG_LEVEL: 'silent',
  DATABASE_URL: TEST_DATABASE_URL,
  JWT_SECRET: 'test-secret-with-at-least-32-characters-long',
  ACCESS_TOKEN_TTL: '15m',
  REFRESH_TOKEN_TTL_DAYS: '30',
  CORS_ORIGINS: '',
} satisfies NodeJS.ProcessEnv;
