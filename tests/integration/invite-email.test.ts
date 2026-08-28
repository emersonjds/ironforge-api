import { afterEach, describe, expect, it, vi } from 'vitest';
import { bearer, createTestApp, registerCoach } from '../helpers/app.js';

const { app } = await createTestApp({
  EMAIL_API_KEY: 'test-key',
  EMAIL_FROM: 'IronForge <no-reply@ironforge.test>',
});

afterEach(() => {
  vi.restoreAllMocks();
});

function createInvite(token: string) {
  return app.inject({
    method: 'POST',
    url: '/athletes/invites',
    headers: bearer(token),
    payload: { email: 'aluno@ironforge.test' },
  });
}

describe('invite email', () => {
  it('sends the invite to the athlete address', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
    const session = await registerCoach(app);

    const response = await createInvite(session.accessToken);

    expect(response.statusCode).toBe(201);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledOnce());

    const [, init] = fetchSpy.mock.calls[0]!;
    const body = JSON.parse(String(init?.body));
    expect(body.to).toEqual(['aluno@ironforge.test']);
    expect(body.text).toContain(response.json().deepLink);
  });

  it('still creates the invite when the provider is down', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('provider unreachable'));
    const session = await registerCoach(app);

    const response = await createInvite(session.accessToken);

    expect(response.statusCode).toBe(201);
    expect(response.json().deepLink).toMatch(/^ironforge:\/\/invite\//);
  });

  it('does not try to send when the invite has no address', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
    const session = await registerCoach(app);

    const response = await app.inject({
      method: 'POST',
      url: '/athletes/invites',
      headers: bearer(session.accessToken),
      payload: {},
    });

    expect(response.statusCode).toBe(201);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
