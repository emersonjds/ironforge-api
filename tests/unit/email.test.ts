import { describe, expect, it, vi } from 'vitest';
import { createEmailClient } from '../../src/shared/email/client.js';
import { athleteInvite, passwordReset } from '../../src/shared/email/templates.js';
import type { Env } from '../../src/shared/config/env.js';

function envWith(overrides: Partial<Env>): Env {
  return { EMAIL_API_KEY: undefined, EMAIL_FROM: undefined, ...overrides } as Env;
}

describe('createEmailClient', () => {
  it('sends nothing when the provider is not configured', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    await createEmailClient(envWith({})).send({ to: 'a@b.test', subject: 's', text: 't' });

    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('posts the message when the provider is configured', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));

    await createEmailClient(
      envWith({ EMAIL_API_KEY: 'key', EMAIL_FROM: 'IronForge <no-reply@ironforge.test>' }),
    ).send({ to: 'aluno@ironforge.test', subject: 'assunto', text: 'corpo' });

    expect(fetchSpy).toHaveBeenCalledOnce();
    const [, init] = fetchSpy.mock.calls[0]!;
    expect(JSON.parse(String(init?.body))).toMatchObject({
      to: ['aluno@ironforge.test'],
      subject: 'assunto',
    });

    fetchSpy.mockRestore();
  });

  it('rejects when the provider refuses the message', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 422 }));

    await expect(
      createEmailClient(envWith({ EMAIL_API_KEY: 'key', EMAIL_FROM: 'a@b.test' })).send({
        to: 'x@y.test',
        subject: 's',
        text: 't',
      }),
    ).rejects.toThrow('422');

    fetchSpy.mockRestore();
  });
});

describe('templates', () => {
  it('puts the deep link and the coach name in the invite', () => {
    const message = athleteInvite({
      to: 'aluno@ironforge.test',
      coachName: 'Marina',
      deepLink: 'ironforge://invite/abc',
      expiresAt: new Date('2026-09-10T12:00:00Z'),
    });

    expect(message.subject).toContain('Marina');
    expect(message.text).toContain('ironforge://invite/abc');
    expect(message.text).toContain('10/09/2026');
  });

  it('tells the reader to ignore a reset they did not ask for', () => {
    const message = passwordReset({
      to: 'aluno@ironforge.test',
      resetLink: 'https://painel.test/reset?token=abc',
      expiresInMinutes: 30,
    });

    expect(message.text).toContain('https://painel.test/reset?token=abc');
    expect(message.text).toContain('30 minutos');
    expect(message.text).toContain('ignore esta mensagem');
  });
});
