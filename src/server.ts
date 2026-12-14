import { loadEnv } from './shared/config/env.js';
import { createDatabase } from './shared/db/client.js';
import { buildApp } from './shared/http/app.js';

const env = loadEnv();
const { db, client } = createDatabase(
  env.DATABASE_URL,
  10,
  env.NODE_ENV === 'production' && env.DATABASE_SSL === 'verify-full',
);
const app = await buildApp({ env, db });

const shutdown = async () => {
  await app.close();
  await client.end();
  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

await app.listen({ port: env.PORT, host: env.HOST });
