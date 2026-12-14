import { z } from 'zod';

const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  '12345678',
  '123456789',
  'qwerty123',
  'qwertyuiop',
  'letmein123',
  'iloveyou1',
  'admin1234',
  'welcome123',
  'abc123456',
  '1q2w3e4r5t',
  'football1',
  'baseball1',
  'dragon123',
  'monkey123',
  'sunshine1',
  'princess1',
  'superman1',
  'trustno1',
  'starwars1',
  'changeme1',
]);

export const registerBodySchema = z
  .object({
    email: z.email(),
    password: z.string().min(10).max(128),
    displayName: z.string().min(2).max(80),
    profile: z.enum(['coach', 'athlete']),
    slug: z
      .string()
      .min(3)
      .max(40)
      .regex(/^[a-z0-9-]+$/, 'Slug accepts lowercase letters, numbers and hyphens only.')
      .optional(),
    inviteToken: z.string().optional(),
  })
  .refine((data) => !COMMON_PASSWORDS.has(data.password.toLowerCase()), {
    message: 'This password is too common. Choose something less predictable.',
    path: ['password'],
  })
  .refine(
    (data) => {
      const localPart = data.email.split('@')[0]?.toLowerCase();

      if (!localPart || localPart.length < 4) {
        return true;
      }

      return !data.password.toLowerCase().includes(localPart);
    },
    { message: 'Password must not contain your email address.', path: ['password'] },
  );

export const loginBodySchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export const refreshBodySchema = z.object({
  refreshToken: z.string().min(1),
});

export const userSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  coachId: z.uuid().nullable(),
  athleteId: z.uuid().nullable(),
  createdAt: z.date(),
});

export const authResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  user: userSchema,
});

export type RegisterBody = z.infer<typeof registerBodySchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
export type AuthenticatedUserView = z.infer<typeof userSchema>;

export const forgotPasswordBodySchema = z.object({
  email: z.email(),
});

export const resetPasswordBodySchema = z.object({
  token: z.string().min(1).max(200),
  password: z.string().min(8).max(128),
});

export const inviteTokenParamsSchema = z.object({
  token: z.string().min(1).max(200),
});

export const invitePreviewSchema = z.object({
  coachName: z.string(),
  coachAvatarUrl: z.string().nullable(),
  coachBio: z.string().nullable(),
  athleteEmail: z.email().nullable(),
  expiresAt: z.date(),
});

export type InvitePreview = z.infer<typeof invitePreviewSchema>;
export type ForgotPasswordBody = z.infer<typeof forgotPasswordBodySchema>;
export type ResetPasswordBody = z.infer<typeof resetPasswordBodySchema>;
