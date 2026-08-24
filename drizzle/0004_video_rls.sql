-- Video tables were added after the first RLS sweep. The platform catalog
-- (coach_id is null) is readable by everyone and writable by nobody through the
-- API; a coach only ever touches rows they own.
--
-- exercise_demos carries its own coach_id: two coaches attach the same platform
-- video to the same exercise with their own note and their own primary, and
-- neither can see or overwrite the other's link.

ALTER TABLE videos ENABLE ROW LEVEL SECURITY;
CREATE POLICY videos_tenant ON videos
  USING (coach_id IS NULL OR coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());

ALTER TABLE exercise_demos ENABLE ROW LEVEL SECURITY;
CREATE POLICY exercise_demos_tenant ON exercise_demos
  USING (coach_id IS NULL OR coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());
