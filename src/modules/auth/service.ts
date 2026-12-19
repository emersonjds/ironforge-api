import { randomBytes } from 'node:crypto';
import { hashPassword, verifyPassword } from '../../shared/auth/password.js';
import { generateRefreshToken, hashToken, refreshTokenExpiry } from '../../shared/auth/tokens.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../../shared/http/errors.js';
import { type AuthRepository, InviteAlreadyAcceptedError, type UserRecord } from './repository.js';
import type { AuthenticatedUserView, InvitePreview, LoginBody, RegisterBody } from './schema.js';

const DUMMY_PASSWORD_HASH = await hashPassword(randomBytes(32).toString('hex'));

const UNIQUE_VIOLATION = '23505';
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_BASE_MINUTES = 1;
const LOCKOUT_MAX_MINUTES = 30;

function hasPostgresCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function isUniqueViolation(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;

  return hasPostgresCode(error, UNIQUE_VIOLATION) || hasPostgresCode(cause, UNIQUE_VIOLATION);
}

function lockoutDurationMs(failedAttempts: number): number {
  const overage = failedAttempts - MAX_FAILED_LOGIN_ATTEMPTS;
  const minutes = Math.min(LOCKOUT_BASE_MINUTES * 2 ** overage, LOCKOUT_MAX_MINUTES);

  return minutes * 60_000;
}

type SignAccessToken = (payload: {
  sub: string;
  email: string;
  coachId?: string;
  athleteId?: string;
}) => string;

export const PASSWORD_RESET_TTL_MINUTES = 30;

export function createAuthService(deps: {
  repository: AuthRepository;
  signAccessToken: SignAccessToken;
  refreshTokenTtlDays: number;
  sendPasswordReset?: (params: { to: string; token: string }) => Promise<void>;
}) {
  const { repository, signAccessToken, refreshTokenTtlDays, sendPasswordReset } = deps;

  async function issueSession(user: UserRecord, familyId?: string) {
    const { coachId, athleteId } = await repository.findProfiles(user.id);
    const refresh = generateRefreshToken();
    const stored = await repository.insertRefreshToken({
      userId: user.id,
      tokenHash: refresh.tokenHash,
      familyId: familyId ?? refresh.familyId,
      expiresAt: refreshTokenExpiry(refreshTokenTtlDays),
    });

    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      ...(coachId ? { coachId } : {}),
      ...(athleteId ? { athleteId } : {}),
    });

    return {
      accessToken,
      refreshToken: refresh.token,
      storedTokenId: stored.id,
      user: toUserView(user, coachId, athleteId),
    };
  }

  async function findUsableInvite(token: string) {
    const invite = await repository.findPendingInvite(hashToken(token));

    if (!invite) {
      throw new BadRequestError('INVALID_INVITE', 'Invite token is invalid or already used.');
    }

    if (invite.expiresAt.getTime() < Date.now()) {
      throw new BadRequestError('INVITE_EXPIRED', 'Invite token has expired.');
    }

    return invite;
  }

  return {
    async previewInvite(token: string): Promise<InvitePreview> {
      const invite = await findUsableInvite(token);
      const coach = await repository.findCoachCard(invite.coachId);

      if (!coach) {
        throw new BadRequestError('INVALID_INVITE', 'Invite token is invalid or already used.');
      }

      return {
        coachName: coach.name,
        coachAvatarUrl: coach.avatarUrl,
        coachBio: coach.bio,
        athleteEmail: invite.email,
        expiresAt: invite.expiresAt,
      };
    },

    async register(body: RegisterBody) {
      if (await repository.findUserByEmail(body.email)) {
        throw new ConflictError('EMAIL_ALREADY_REGISTERED', 'This email is already registered.');
      }

      const passwordHash = await hashPassword(body.password);

      if (body.profile === 'coach') {
        const slug = body.slug ?? buildSlug(body.displayName);

        if (await repository.isSlugTaken(slug)) {
          throw new ConflictError('SLUG_ALREADY_TAKEN', 'This public page slug is already taken.');
        }

        try {
          const user = await repository.createCoach({
            email: body.email,
            passwordHash,
            displayName: body.displayName,
            slug,
          });

          return issueSession(user);
        } catch (error) {
          if (isUniqueViolation(error)) {
            throw new ConflictError('EMAIL_ALREADY_REGISTERED', 'This email is already registered.');
          }

          throw error;
        }
      }

      const invite = body.inviteToken ? await findUsableInvite(body.inviteToken) : undefined;

      if (invite?.email && invite.email.toLowerCase() !== body.email.toLowerCase()) {
        throw new BadRequestError(
          'INVITE_EMAIL_MISMATCH',
          'This invite was issued for a different email address.',
        );
      }

      if (invite) {
        const maxAthletes = await repository.getCoachMaxAthletes(invite.coachId);

        if (maxAthletes !== null && (await repository.countActiveAthletes(invite.coachId)) >= maxAthletes) {
          throw new ConflictError('ATHLETE_LIMIT_REACHED', 'This coach has reached their athlete limit.');
        }
      }

      try {
        const user = await repository.createAthlete({
          email: body.email,
          passwordHash,
          displayName: body.displayName,
          coachId: invite?.coachId ?? null,
          inviteId: invite?.id ?? null,
          phone: invite?.phone ?? null,
        });

        return await issueSession(user);
      } catch (error) {
        if (error instanceof InviteAlreadyAcceptedError) {
          throw new BadRequestError('INVALID_INVITE', 'Invite token is invalid or already used.');
        }

        if (isUniqueViolation(error)) {
          throw new ConflictError('EMAIL_ALREADY_REGISTERED', 'This email is already registered.');
        }

        throw error;
      }
    },

    async login(body: LoginBody) {
      const user = await repository.findUserByEmail(body.email);

      if (user?.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
        throw new UnauthorizedError('ACCOUNT_LOCKED', 'Too many failed attempts. Try again later.');
      }

      const valid = await verifyPassword(user?.passwordHash ?? DUMMY_PASSWORD_HASH, body.password);

      if (!user || !valid) {
        if (user) {
          const attempts = await repository.incrementFailedAttempts(user.id);

          if (attempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
            await repository.lockUntil(user.id, new Date(Date.now() + lockoutDurationMs(attempts)));
          }
        }

        throw new UnauthorizedError('INVALID_CREDENTIALS', 'Email or password is incorrect.');
      }

      await repository.resetFailedAttempts(user.id);

      return issueSession(user);
    },

    async refresh(token: string) {
      const stored = await repository.findRefreshToken(hashToken(token));

      if (!stored) {
        throw new UnauthorizedError('INVALID_REFRESH_TOKEN', 'Refresh token is invalid.');
      }

      if (stored.revokedAt) {
        await repository.revokeFamily(stored.familyId);
        throw new UnauthorizedError('REFRESH_TOKEN_REUSED', 'Refresh token was already used.');
      }

      if (stored.expiresAt.getTime() < Date.now()) {
        throw new UnauthorizedError('REFRESH_TOKEN_EXPIRED', 'Refresh token has expired.');
      }

      const revoked = await repository.revokeToken(stored.id, null);

      if (!revoked) {
        await repository.revokeFamily(stored.familyId);
        throw new UnauthorizedError('REFRESH_TOKEN_REUSED', 'Refresh token was already used.');
      }

      const user = await repository.findUserById(stored.userId);

      if (!user) {
        throw new UnauthorizedError('INVALID_REFRESH_TOKEN', 'Refresh token is invalid.');
      }

      const session = await issueSession(user, stored.familyId);
      await repository.setReplacedBy(stored.id, session.storedTokenId);

      return session;
    },

    async logout(token: string) {
      const stored = await repository.findRefreshToken(hashToken(token));

      if (stored && !stored.revokedAt) {
        await repository.revokeToken(stored.id, null);
      }
    },

    async me(userId: string): Promise<AuthenticatedUserView> {
      const user = await repository.findUserById(userId);

      if (!user) {
        throw new NotFoundError('USER_NOT_FOUND', 'User not found.');
      }

      const { coachId, athleteId } = await repository.findProfiles(user.id);

      return toUserView(user, coachId, athleteId);
    },

    /**
     * Always resolves the same way. Telling the caller whether an address is
     * registered turns this route into an account enumeration oracle, and the
     * login path already goes out of its way to avoid that.
     */
    async requestPasswordReset(email: string) {
      const user = await repository.findUserByEmail(email);

      if (!user) return;

      const token = randomBytes(32).toString('base64url');

      await repository.createPasswordResetToken({
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000),
      });

      await sendPasswordReset?.({ to: user.email, token });
    },

    async resetPassword(token: string, password: string) {
      const stored = await repository.findUnusedResetToken(hashToken(token));

      if (!stored) {
        throw new BadRequestError('INVALID_RESET_TOKEN', 'This reset link is invalid or already used.');
      }

      if (stored.expiresAt.getTime() < Date.now()) {
        throw new BadRequestError('RESET_TOKEN_EXPIRED', 'This reset link has expired.');
      }

      const claimed = await repository.consumeResetTokenAndSetPassword(
        stored.id,
        stored.userId,
        await hashPassword(password),
      );

      if (!claimed) {
        throw new BadRequestError('INVALID_RESET_TOKEN', 'This reset link is invalid or already used.');
      }
    },
  };
}

function toUserView(
  user: UserRecord,
  coachId: string | null,
  athleteId: string | null,
): AuthenticatedUserView {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    coachId,
    athleteId,
    createdAt: user.createdAt,
  };
}

function buildSlug(displayName: string): string {
  const base = displayName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);

  return `${base || 'coach'}-${randomBytes(3).toString('hex')}`;
}

export type AuthService = ReturnType<typeof createAuthService>;
