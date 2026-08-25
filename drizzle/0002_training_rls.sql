-- Adds RLS to the three training tables missing it in 0001 (health data under LGPD),
-- and tightens the orphan-row disjuncts that let any tenant read/write a terminated
-- athlete's profile or a null-coach assigned plan.

ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY sessions_tenant ON sessions USING (
  athlete_id = current_coach_id() OR EXISTS (
    SELECT 1 FROM coach_athlete_relations r
    WHERE r.athlete_id = sessions.athlete_id
      AND r.coach_id = current_coach_id() AND r.status = 'active'
  )
) WITH CHECK (
  athlete_id = current_coach_id() OR EXISTS (
    SELECT 1 FROM coach_athlete_relations r
    WHERE r.athlete_id = sessions.athlete_id
      AND r.coach_id = current_coach_id() AND r.status = 'active'
  )
);

ALTER TABLE set_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY set_logs_tenant ON set_logs USING (
  EXISTS (
    SELECT 1 FROM sessions s
    WHERE s.id = set_logs.session_id
      AND (
        s.athlete_id = current_coach_id() OR EXISTS (
          SELECT 1 FROM coach_athlete_relations r
          WHERE r.athlete_id = s.athlete_id
            AND r.coach_id = current_coach_id() AND r.status = 'active'
        )
      )
  )
) WITH CHECK (
  EXISTS (
    SELECT 1 FROM sessions s
    WHERE s.id = set_logs.session_id
      AND (
        s.athlete_id = current_coach_id() OR EXISTS (
          SELECT 1 FROM coach_athlete_relations r
          WHERE r.athlete_id = s.athlete_id
            AND r.coach_id = current_coach_id() AND r.status = 'active'
        )
      )
  )
);

ALTER TABLE load_history_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY load_history_entries_tenant ON load_history_entries USING (
  athlete_id = current_coach_id() OR EXISTS (
    SELECT 1 FROM coach_athlete_relations r
    WHERE r.athlete_id = load_history_entries.athlete_id
      AND r.coach_id = current_coach_id() AND r.status = 'active'
  )
) WITH CHECK (
  athlete_id = current_coach_id() OR EXISTS (
    SELECT 1 FROM coach_athlete_relations r
    WHERE r.athlete_id = load_history_entries.athlete_id
      AND r.coach_id = current_coach_id() AND r.status = 'active'
  )
);

DROP POLICY athlete_profiles_tenant ON athlete_profiles;
CREATE POLICY athlete_profiles_tenant ON athlete_profiles
  USING (coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());

DROP POLICY assigned_plans_tenant ON assigned_plans;
CREATE POLICY assigned_plans_tenant ON assigned_plans
  USING (coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());

DROP POLICY exercises_tenant ON exercises;
CREATE POLICY exercises_tenant ON exercises
  USING (owner_coach_id IS NULL OR owner_coach_id = current_coach_id())
  WITH CHECK (owner_coach_id = current_coach_id());
