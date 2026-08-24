-- Video tables were added after the first RLS sweep. Same shape as exercises:
-- the platform catalog (coach_id is null) is readable by everyone and writable
-- by nobody through the API, and a coach only ever touches their own rows.

ALTER TABLE videos ENABLE ROW LEVEL SECURITY;
CREATE POLICY videos_tenant ON videos
  USING (coach_id IS NULL OR coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());

ALTER TABLE exercise_demos ENABLE ROW LEVEL SECURITY;
CREATE POLICY exercise_demos_tenant ON exercise_demos
  USING (
    EXISTS (
      SELECT 1 FROM videos v
      WHERE v.id = exercise_demos.video_id
        AND (v.coach_id IS NULL OR v.coach_id = current_coach_id())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM videos v
      WHERE v.id = exercise_demos.video_id
        AND v.coach_id = current_coach_id()
    )
  );
