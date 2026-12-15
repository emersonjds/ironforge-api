import type { LeadsRepository } from './repository.js';
import type { CreateLeadBody } from './schema.js';

export const LEAD_CONSENT_VERSION = 'lp-2026-12-14';

export const createLeadsService = (deps: { repository: LeadsRepository }) => ({
  /** Resolves to the new lead id, or null when nothing was stored (honeypot or recent duplicate). */
  receive: async ({ website, consent: _consent, ...lead }: CreateLeadBody) => {
    if (website) return null;
    return deps.repository.insertUnlessRecent({
      ...lead,
      consentVersion: LEAD_CONSENT_VERSION,
      consentedAt: new Date(),
    });
  },
});
