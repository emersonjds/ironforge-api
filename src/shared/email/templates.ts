import type { EmailMessage } from './client.js';

interface InviteParams {
  to: string;
  coachName: string;
  deepLink: string;
  expiresAt: Date;
}

interface PasswordResetParams {
  to: string;
  resetLink: string;
  expiresInMinutes: number;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function athleteInvite({ to, coachName, deepLink, expiresAt }: InviteParams): EmailMessage {
  return {
    to,
    subject: `${coachName} convidou você para treinar no IronForge`,
    text: [
      `${coachName} está te esperando no IronForge.`,
      '',
      'Toque no link abaixo pelo celular para criar sua conta e receber seu treino:',
      deepLink,
      '',
      `O convite vale até ${formatDate(expiresAt)}.`,
      '',
      'Se você não esperava este convite, é só ignorar esta mensagem.',
    ].join('\n'),
  };
}

export function passwordReset({ to, resetLink, expiresInMinutes }: PasswordResetParams): EmailMessage {
  return {
    to,
    subject: 'Redefinir sua senha do IronForge',
    text: [
      'Recebemos um pedido para redefinir sua senha.',
      '',
      'Use o link abaixo para escolher uma nova:',
      resetLink,
      '',
      `O link vale por ${expiresInMinutes} minutos e só pode ser usado uma vez.`,
      '',
      'Se não foi você que pediu, ignore esta mensagem — sua senha continua a mesma.',
    ].join('\n'),
  };
}
