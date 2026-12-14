import { z } from 'zod';

const KNOWN_PLACEHOLDER_SECRETS = ['change-me', 'changeme', 'secret', 'your-secret-here'];
const MIN_PRODUCTION_SECRET_ENTROPY = 12;

function isKnownPlaceholderSecret(secret: string): boolean {
  const normalized = secret.toLowerCase();

  return KNOWN_PLACEHOLDER_SECRETS.some((placeholder) => normalized.includes(placeholder));
}

function hasMinimumEntropy(secret: string): boolean {
  return new Set(secret).size >= MIN_PRODUCTION_SECRET_ENTROPY;
}

const JWT_SECRET_HINT = 'Generate a real secret, e.g. `openssl rand -base64 48`.';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3333),
    HOST: z.string().default('0.0.0.0'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    DATABASE_URL: z.string().url(),
    JWT_SECRET: z.string().min(32),
    ACCESS_TOKEN_TTL: z.string().default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
    STORAGE_ENDPOINT: z.url().optional(),
    STORAGE_REGION: z.string().default('us-east-1'),
    STORAGE_BUCKET: z.string().default('ironforge-videos'),
    STORAGE_ACCESS_KEY: z.string().optional(),
    STORAGE_SECRET_KEY: z.string().optional(),
    STORAGE_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => (value === undefined ? undefined : value === 'true')),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    /**
     * Which proxies in front of the container are trusted for `X-Forwarded-For`.
     * Rate limiting keys on `request.ip`; left empty behind a platform edge,
     * every caller shares a single bucket. Trusting any proxy is the opposite
     * mistake — the caller then picks their own key and the limit means nothing.
     * Set to the platform's edge subnet, or `loopback,linklocal,uniquelocal`.
     */
    TRUSTED_PROXIES: z.string().default(''),
    /** `disable` only for a database reached over an encrypted private network (Railway). */
    DATABASE_SSL: z.enum(['verify-full', 'disable']).default('verify-full'),
    /**
     * Both empty disables sending: every flow still works and the message goes
     * nowhere. The sending domain needs SPF and DKIM verified at the provider,
     * or the invite lands in spam and the athlete never arrives.
     */
    EMAIL_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().optional(),
    WEB_APP_URL: z.string().url().default('http://localhost:3000'),
  })
  .superRefine((data, ctx) => {
    if (isKnownPlaceholderSecret(data.JWT_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: `JWT_SECRET looks like a placeholder value copied from .env.example. ${JWT_SECRET_HINT}`,
      });

      return;
    }

    if (data.NODE_ENV === 'production' && !hasMinimumEntropy(data.JWT_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: `JWT_SECRET has too little entropy for production (needs at least ${MIN_PRODUCTION_SECRET_ENTROPY} distinct characters). ${JWT_SECRET_HINT}`,
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);

  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n${issues.join('\n')}`);
  }

  return parsed.data;
}
