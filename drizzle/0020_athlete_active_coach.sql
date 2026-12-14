-- An athlete request carries no coach tenant, and coach_athlete_relations is
-- FORCE RLS on coach_id = current_coach_id(), so the athlete cannot find their
-- own coach without this lookup. It returns only the coach id.
-- Down: DROP FUNCTION athlete_active_coach_id(uuid); and restore exercise_demos_tenant from 0004.
CREATE OR REPLACE FUNCTION athlete_active_coach_id(athlete uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coach_id FROM coach_athlete_relations
  WHERE athlete_id = athlete AND status = 'active'
  ORDER BY started_at DESC
  LIMIT 1;
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION athlete_active_coach_id(uuid) TO ironforge_app;
--> statement-breakpoint
-- Platform demo links stay readable by every coach but writable by none.
DROP POLICY exercise_demos_tenant ON exercise_demos;
--> statement-breakpoint
CREATE POLICY exercise_demos_read ON exercise_demos FOR SELECT
  USING (coach_id IS NULL OR coach_id = current_coach_id());
--> statement-breakpoint
CREATE POLICY exercise_demos_write ON exercise_demos FOR ALL
  USING (coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());
