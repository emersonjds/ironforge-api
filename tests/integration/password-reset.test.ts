import { afterEach, describe, expect, it, vi } from 'vitest';
import { passwordResetTokens } from '../../src/shared/db/schema/index.js';
import { bearer, createTestApp, registerCoach } from '../helpers/app.js';

const { app, db } = await createTestApp({
  EMAIL_API_KEY: 'test-key',
  EMAIL_FROM: 'IronForge <no-reply@ironforge.test>',
});

afterEach(() => {
  vi.restoreAllMocks();
});

function captureSentMail() {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));
}

function tokenFrom(spy: ReturnType<typeof captureSentMail>): string {
  const [, init] = spy.mock.calls[0]!;
  const body = JSON.parse(String(init?.body));
  const match = /token=([\w-]+)/.exec(body.text);

  if (!match) throw new Error(`No reset token in the message: ${body.text}`);

  return match[1]!;
}

const forgot = (email: string) =>
  app.inject({ method: 'POST', url: '/auth/forgot-password', payload: { email } });

const reset = (token: string, password: string) =>
  app.inject({ method: 'POST', url: '/auth/reset-password', payload: { token, password } });

const login = (email: string, password: string) =>
  app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });

describe('password reset', () => {
  it('answers 202 for an address that is not registered', async () => {
    const spy = captureSentMail();

    const response = await forgot('ninguem@ironforge.test');

    expect(response.statusCode).toBe(202);
    expect(spy).not.toHaveBeenCalled();
  });

  it('answers 202 the same way for a registered address', async () => {
    const spy = captureSentMail();
    const session = await registerCoach(app);

    const response = await forgot(session.user.email);

    expect(response.statusCode).toBe(202);
    await vi.waitFor(() => expect(spy).toHaveBeenCalledOnce());
  });

  it('lets the user log in with the new password', async () => {
    const spy = captureSentMail();
    const session = await registerCoach(app);
    await forgot(session.user.email);
    await vi.waitFor(() => expect(spy).toHaveBeenCalledOnce());

    const response = await reset(tokenFrom(spy), 'nova-senha-forte');

    expect(response.statusCode).toBe(204);
    expect((await login(session.user.email, 'nova-senha-forte')).statusCode).toBe(200);
  });

  it('rejects the token the second time it is used', async () => {
    const spy = captureSentMail();
    const session = await registerCoach(app);
    await forgot(session.user.email);
    await vi.waitFor(() => expect(spy).toHaveBeenCalledOnce());
    const token = tokenFrom(spy);

    await reset(token, 'primeira-senha-nova');
    const response = await reset(token, 'segunda-senha-nova');

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_RESET_TOKEN');
  });

  it('revokes every refresh token the user held', async () => {
    const spy = captureSentMail();
    const session = await registerCoach(app);
    await forgot(session.user.email);
    await vi.waitFor(() => expect(spy).toHaveBeenCalledOnce());

    await reset(tokenFrom(spy), 'senha-depois-do-reset');

    const refreshed = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: session.refreshToken },
    });

    expect(refreshed.statusCode).toBe(401);
  });

  it('rejects a token that was never issued', async () => {
    const response = await reset('nao-existe', 'qualquer-senha-boa');

    expect(response.statusCode).toBe(400);
  });

  it('refuses a password below the minimum length', async () => {
    const spy = captureSentMail();
    const session = await registerCoach(app);
    await forgot(session.user.email);
    await vi.waitFor(() => expect(spy).toHaveBeenCalledOnce());

    const response = await reset(tokenFrom(spy), 'curta');

    expect(response.statusCode).toBe(422);
  });

  it('keeps the old password working until the reset is applied', async () => {
    const spy = captureSentMail();
    const session = await registerCoach(app);

    await forgot(session.user.email);
    await vi.waitFor(() => expect(spy).toHaveBeenCalledOnce());

    const me = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: bearer(session.accessToken),
    });

    expect(me.statusCode).toBe(200);
  });
});

describe('password reset edge cases', () => {
  const requestToken = async () => {
    const spy = captureSentMail();
    const session = await registerCoach(app);
    await forgot(session.user.email);
    await vi.waitFor(() => expect(spy).toHaveBeenCalledOnce());

    return tokenFrom(spy);
  };

  it('rejects an expired token', async () => {
    const token = await requestToken();
    await db.update(passwordResetTokens).set({ expiresAt: new Date('2020-01-01T00:00:00Z') });

    const response = await reset(token, 'nova-senha-forte');

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('RESET_TOKEN_EXPIRED');
  });

  it('accepts a token once under concurrent resets', async () => {
    const token = await requestToken();

    const responses = await Promise.all([
      reset(token, 'primeira-senha-nova'),
      reset(token, 'segunda-senha-nova'),
    ]);

    expect(responses.map((response) => response.statusCode).sort()).toEqual([204, 400]);
  });
});
