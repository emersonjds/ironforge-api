import type { Env } from '../config/env.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailClient {
  send: (message: EmailMessage) => Promise<void>;
}

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const SEND_TIMEOUT_MS = 5000;

/**
 * Resend speaks plain JSON over HTTPS, so the SDK would buy nothing a fetch
 * does not already do — and it would pin the whole project to one vendor.
 */
function resendClient(apiKey: string, from: string): EmailClient {
  return {
    async send(message) {
      const response = await fetch(RESEND_ENDPOINT, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });

      if (!response.ok) {
        throw new Error(`Email provider rejected the message with ${response.status}`);
      }
    },
  };
}

/**
 * Without credentials the API still runs and every flow that sends mail still
 * works — the message goes nowhere. Local development and CI need no provider,
 * and a production deploy missing the key degrades instead of breaking.
 */
function noopClient(): EmailClient {
  return { send: async () => {} };
}

export function createEmailClient(env: Env): EmailClient {
  if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) return noopClient();

  return resendClient(env.EMAIL_API_KEY, env.EMAIL_FROM);
}
