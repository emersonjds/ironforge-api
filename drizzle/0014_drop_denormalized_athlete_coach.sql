-- athlete_profiles.coach_id was a second copy of what coach_athlete_relations
-- already models. Two sources of truth for one relationship is what produced
-- both the leak 0002 had to close and the write that 0013 could not allow: the
-- column went stale the moment a relationship ended.

-- The policy has to stop reading the column before the column can go. It asks
-- the relation table instead, for a row of any status: tenant isolation answers
-- "is this athlete mine at all", and whether the coaching is active, pending or
-- suspended is a product rule the services already apply.
DROP POLICY IF EXISTS athlete_profiles_tenant ON athlete_profiles;
CREATE POLICY athlete_profiles_tenant ON athlete_profiles
  USING (
    EXISTS (
      SELECT 1 FROM coach_athlete_relations r
      WHERE r.athlete_id = athlete_profiles.user_id
        AND r.coach_id = current_coach_id()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM coach_athlete_relations r
      WHERE r.athlete_id = athlete_profiles.user_id
        AND r.coach_id = current_coach_id()
    )
  );

DROP INDEX IF EXISTS athlete_profiles_coach_idx;
ALTER TABLE athlete_profiles DROP COLUMN coach_id;
