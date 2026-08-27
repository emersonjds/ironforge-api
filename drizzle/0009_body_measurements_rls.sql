-- Health data under LGPD, same shape as the training tables in 0002: readable by
-- the owning athlete or their active coach, nobody else. FORCE is set on both
-- tables even though the app connects as the table owner and currently bypasses
-- RLS entirely (SPA-123, open) — so the day that gap closes, these two tables
-- are already correct instead of silently wide open.

ALTER TABLE body_measurements ENABLE ROW LEVEL SECURITY;
ALTER TABLE body_measurements FORCE ROW LEVEL SECURITY;
CREATE POLICY body_measurements_tenant ON body_measurements USING (
  athlete_id = current_coach_id() OR EXISTS (
    SELECT 1 FROM coach_athlete_relations r
    WHERE r.athlete_id = body_measurements.athlete_id
      AND r.coach_id = current_coach_id() AND r.status = 'active'
  )
) WITH CHECK (
  athlete_id = current_coach_id() OR EXISTS (
    SELECT 1 FROM coach_athlete_relations r
    WHERE r.athlete_id = body_measurements.athlete_id
      AND r.coach_id = current_coach_id() AND r.status = 'active'
  )
);

ALTER TABLE progress_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE progress_photos FORCE ROW LEVEL SECURITY;
CREATE POLICY progress_photos_tenant ON progress_photos USING (
  athlete_id = current_coach_id() OR EXISTS (
    SELECT 1 FROM coach_athlete_relations r
    WHERE r.athlete_id = progress_photos.athlete_id
      AND r.coach_id = current_coach_id() AND r.status = 'active'
  )
) WITH CHECK (
  athlete_id = current_coach_id() OR EXISTS (
    SELECT 1 FROM coach_athlete_relations r
    WHERE r.athlete_id = progress_photos.athlete_id
      AND r.coach_id = current_coach_id() AND r.status = 'active'
  )
);
