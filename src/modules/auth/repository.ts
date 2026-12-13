import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from '../../shared/db/client.js';
import {
  athleteInvites,
  athleteProfiles,
  coachAthleteRelations,
  coachProfiles,
  passwordResetTokens,
  refreshTokens,
  users,
} from '../../shared/db/schema/index.js';

export type UserRecord = typeof users.$inferSelect;

export class InviteAlreadyAcceptedError extends Error {
  constructor() {
    super('Invite was already accepted.');
    this.name = 'InviteAlreadyAcceptedError';
  }
}

export function createAuthRepository(db: Database) {
  return {
    async findUserByEmail(email: string) {
      const [row] = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = lower(${email})`)
        .limit(1);

      return row;
    },

    async findUserById(id: string) {
      const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);

      return row;
    },

    async findProfiles(userId: string) {
      const [coach] = await db
        .select({ userId: coachProfiles.userId })
        .from(coachProfiles)
        .where(eq(coachProfiles.userId, userId))
        .limit(1);
      const [athlete] = await db
        .select({ userId: athleteProfiles.userId })
        .from(athleteProfiles)
        .where(eq(athleteProfiles.userId, userId))
        .limit(1);

      return { coachId: coach?.userId ?? null, athleteId: athlete?.userId ?? null };
    },

    async isSlugTaken(slug: string) {
      const [row] = await db
        .select({ slug: coachProfiles.slug })
        .from(coachProfiles)
        .where(eq(coachProfiles.slug, slug))
        .limit(1);

      return Boolean(row);
    },

    async findPendingInvite(tokenHash: string) {
      const [row] = await db
        .select()
        .from(athleteInvites)
        .where(and(eq(athleteInvites.tokenHash, tokenHash), isNull(athleteInvites.acceptedAt)))
        .limit(1);

      return row;
    },

    async findCoachCard(coachId: string) {
      const [row] = await db
        .select({ name: users.displayName, avatarUrl: users.avatarUrl, bio: coachProfiles.bio })
        .from(coachProfiles)
        .innerJoin(users, eq(users.id, coachProfiles.userId))
        .where(eq(coachProfiles.userId, coachId))
        .limit(1);

      return row;
    },

    async getCoachMaxAthletes(coachId: string) {
      const [row] = await db
        .select({ maxAthletes: coachProfiles.maxAthletes })
        .from(coachProfiles)
        .where(eq(coachProfiles.userId, coachId))
        .limit(1);

      return row?.maxAthletes ?? null;
    },

    async countActiveAthletes(coachId: string) {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(coachAthleteRelations)
        .where(
          and(eq(coachAthleteRelations.coachId, coachId), eq(coachAthleteRelations.status, 'active')),
        );

      return row?.count ?? 0;
    },

    createCoach(input: { email: string; passwordHash: string; displayName: string; slug: string }) {
      return db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({
            email: input.email,
            passwordHash: input.passwordHash,
            displayName: input.displayName,
          })
          .returning();

        await tx.insert(coachProfiles).values({ userId: user!.id, slug: input.slug });

        return user!;
      });
    },

    createAthlete(input: {
      email: string;
      passwordHash: string;
      displayName: string;
      coachId: string | null;
      inviteId: string | null;
    }) {
      return db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({
            email: input.email,
            passwordHash: input.passwordHash,
            displayName: input.displayName,
          })
          .returning();

        await tx.insert(athleteProfiles).values({ userId: user!.id });

        if (input.coachId) {
          await tx
            .insert(coachAthleteRelations)
            .values({ coachId: input.coachId, athleteId: user!.id, status: 'active' });
        }

        if (input.inviteId) {
          const accepted = await tx
            .update(athleteInvites)
            .set({ acceptedAt: new Date(), acceptedBy: user!.id })
            .where(and(eq(athleteInvites.id, input.inviteId), isNull(athleteInvites.acceptedAt)))
            .returning({ id: athleteInvites.id });

          if (accepted.length === 0) {
            throw new InviteAlreadyAcceptedError();
          }
        }

        return user!;
      });
    },

    async insertRefreshToken(input: {
      userId: string;
      tokenHash: string;
      familyId: string;
      expiresAt: Date;
    }) {
      const [row] = await db.insert(refreshTokens).values(input).returning();

      return row!;
    },

    async findRefreshToken(tokenHash: string) {
      const [row] = await db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, tokenHash))
        .limit(1);

      return row;
    },

    async revokeToken(id: string, replacedBy: string | null) {
      const rows = await db
        .update(refreshTokens)
        .set({ revokedAt: new Date(), replacedBy })
        .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.revokedAt)))
        .returning({ id: refreshTokens.id });

      return rows.length > 0;
    },

    async setReplacedBy(id: string, replacedBy: string) {
      await db.update(refreshTokens).set({ replacedBy }).where(eq(refreshTokens.id, id));
    },

    async createPasswordResetToken(input: { userId: string; tokenHash: string; expiresAt: Date }) {
      const [row] = await db.insert(passwordResetTokens).values(input).returning();

      return row!;
    },

    async findUnusedResetToken(tokenHash: string) {
      const [row] = await db
        .select()
        .from(passwordResetTokens)
        .where(and(eq(passwordResetTokens.tokenHash, tokenHash), isNull(passwordResetTokens.usedAt)))
        .limit(1);

      return row;
    },

    /**
     * Marking used and rotating the password happen together: a reset that
     * changed the password but left the token usable would let the same link
     * be replayed by whoever else has it.
     */
    async consumeResetTokenAndSetPassword(tokenId: string, userId: string, passwordHash: string) {
      return db.transaction(async (tx) => {
        const claimed = await tx
          .update(passwordResetTokens)
          .set({ usedAt: new Date() })
          .where(and(eq(passwordResetTokens.id, tokenId), isNull(passwordResetTokens.usedAt)))
          .returning({ id: passwordResetTokens.id });

        if (claimed.length === 0) return false;

        await tx
          .update(users)
          .set({ passwordHash, updatedAt: new Date() })
          .where(eq(users.id, userId));

        await tx
          .update(refreshTokens)
          .set({ revokedAt: new Date() })
          .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));

        return true;
      });
    },

    async revokeFamily(familyId: string) {
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
    },

    async incrementFailedAttempts(userId: string): Promise<number> {
      const [row] = await db
        .update(users)
        .set({ failedLoginAttempts: sql`${users.failedLoginAttempts} + 1` })
        .where(eq(users.id, userId))
        .returning({ failedLoginAttempts: users.failedLoginAttempts });

      return row!.failedLoginAttempts;
    },

    async lockUntil(userId: string, until: Date) {
      await db.update(users).set({ lockedUntil: until }).where(eq(users.id, userId));
    },

    async resetFailedAttempts(userId: string) {
      await db
        .update(users)
        .set({ failedLoginAttempts: 0, lockedUntil: null })
        .where(eq(users.id, userId));
    },
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
