import { describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';

const RANDOM_ORIGIN = 'http://evil.example.com';

const { app: devApp } = await createTestApp({
  NODE_ENV: 'development',
  CORS_ORIGINS: 'http://localhost:3000',
});

async function preflight(instance: typeof devApp, origin: string) {
  return instance.inject({
    method: 'OPTIONS',
    url: '/auth/login',
    headers: {
      origin,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type',
    },
  });
}

describe('cors', () => {
  it('aceita qualquer origem em desenvolvimento, sem depender da lista', async () => {
    // A porta do painel muda sozinha quando a 3000 está ocupada, e reeditar a
    // lista para descobrir isso custa mais do que protege numa máquina local.
    const response = await preflight(devApp, 'http://localhost:4321');

    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:4321');
  });

  it('não fica preso à lista quando a porta local muda', async () => {
    const response = await preflight(devApp, 'http://localhost:3002');

    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3002');
  });

  it('fora de desenvolvimento, recusa origem que não está na lista', async () => {
    const { app } = await createTestApp({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://app.ironforge.com.br',
    });

    const allowed = await preflight(app, 'https://app.ironforge.com.br');
    const refused = await preflight(app, RANDOM_ORIGIN);

    expect(allowed.headers['access-control-allow-origin']).toBe('https://app.ironforge.com.br');
    // Sem o cabeçalho, o navegador barra a resposta: é isso que impede um site
    // qualquer de disparar chamada autenticada em nome do personal.
    expect(refused.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('fora de desenvolvimento, lista vazia não vira porta aberta', async () => {
    const { app } = await createTestApp({ NODE_ENV: 'production', CORS_ORIGINS: '' });

    const response = await preflight(app, RANDOM_ORIGIN);

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('cors: métodos além do default do plugin', () => {
  it.each(['DELETE', 'PATCH'])('anuncia %s no preflight, senão o navegador barra', async (method) => {
    const response = await devApp.inject({
      method: 'OPTIONS',
      url: '/athletes/b8ea1e21-85b2-43b8-b864-73530fbde4a7',
      headers: {
        origin: 'http://localhost:3000',
        'access-control-request-method': method,
        'access-control-request-headers': 'authorization,content-type',
      },
    });

    expect(response.headers['access-control-allow-methods']).toContain(method);
  });
});
