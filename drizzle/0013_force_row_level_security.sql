-- Row level security was enabled but never in force. Postgres exempts a table's
-- owner from its own policies unless FORCE is set, and the application connects
-- as the owner, so the policies written in 0001, 0002 and 0004 have never once
-- been consulted. This makes them real.

ALTER TABLE coach_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE athlete_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE coach_athlete_relations FORCE ROW LEVEL SECURITY;
ALTER TABLE athlete_invites FORCE ROW LEVEL SECURITY;
ALTER TABLE exercises FORCE ROW LEVEL SECURITY;
ALTER TABLE plan_templates FORCE ROW LEVEL SECURITY;
ALTER TABLE assigned_plans FORCE ROW LEVEL SECURITY;
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE set_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE load_history_entries FORCE ROW LEVEL SECURITY;
ALTER TABLE videos FORCE ROW LEVEL SECURITY;
ALTER TABLE exercise_demos FORCE ROW LEVEL SECURITY;

-- The role existed since 0001 but was NOLOGIN and never assumed, so it granted
-- nothing to nobody. Membership is what lets the connected user drop into it
-- with SET LOCAL ROLE for the length of a tenant transaction.
DO $$
BEGIN
  EXECUTE format('GRANT ironforge_app TO %I', current_user);
END
$$;

-- Slug uniqueness is a global namespace question, not tenant data: a coach must
-- learn that someone else holds a slug without being able to read that someone.
-- The slug is already public (it is the public page URL), so a boolean leaks
-- nothing that the URL does not.
CREATE OR REPLACE FUNCTION is_coach_slug_taken(candidate text, exclude_coach uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM coach_profiles
    WHERE slug = candidate AND user_id <> exclude_coach
  );
$$;

GRANT EXECUTE ON FUNCTION is_coach_slug_taken(text, uuid) TO ironforge_app;

-- Terminating a relationship no longer nulls athlete_profiles.coach_id: the
-- relation row already carries that state, and duplicating it is what dumped
-- every ex-athlete into the coachless pool that 0002 had to close. Callers that
-- need the current coach now read the active relation.
