import { mkdir, writeFile } from 'node:fs/promises';
import { loadEnv } from '../src/shared/config/env.js';
import { createDatabase } from '../src/shared/db/client.js';
import { buildApp } from '../src/shared/http/app.js';

const CONTRACT_SERVERS = [
  { url: 'https://api-production-2a7c791b.up.railway.app', description: 'Production' },
  { url: 'http://localhost:3333', description: 'Local' },
];

const env = loadEnv({
  ...process.env,
  NODE_ENV: 'test',
  JWT_SECRET: process.env.JWT_SECRET ?? 'sYt4kQ9vZpL2hXwR7bNcE1oFdMj8uAgI5rT3nWq6zVxK0lHc',
  DATABASE_URL: process.env.DATABASE_URL ?? 'postgres://ironforge:ironforge@localhost:5432/ironforge',
});

const { db, client } = createDatabase(env.DATABASE_URL, 1);
const app = await buildApp({ env, db });

await app.ready();

await mkdir('docs', { recursive: true });
const contract = { ...app.swagger(), servers: CONTRACT_SERVERS };
await writeFile('docs/openapi.json', `${JSON.stringify(contract, null, 2)}\n`);

await app.close();
await client.end();

console.log('docs/openapi.json updated');
