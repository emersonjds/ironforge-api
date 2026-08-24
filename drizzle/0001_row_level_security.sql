-- Safety net for tenant isolation. The application guard filtering by coach_id in
-- every repository stays the primary mechanism; these policies only catch a bug in it.
-- Policies read app.current_coach_id, which withTenant() sets with SET LOCAL inside
-- the request transaction.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ironforge_app') THEN
    CREATE ROLE ironforge_app NOLOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO ironforge_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ironforge_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ironforge_app;

CREATE OR REPLACE FUNCTION current_coach_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.current_coach_id', true), '')::uuid;
$$;

ALTER TABLE coach_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY coach_profiles_tenant ON coach_profiles
  USING (user_id = current_coach_id())
  WITH CHECK (user_id = current_coach_id());

ALTER TABLE athlete_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY athlete_profiles_tenant ON athlete_profiles
  USING (coach_id IS NULL OR coach_id = current_coach_id())
  WITH CHECK (coach_id IS NULL OR coach_id = current_coach_id());

ALTER TABLE coach_athlete_relations ENABLE ROW LEVEL SECURITY;
CREATE POLICY coach_athlete_relations_tenant ON coach_athlete_relations
  USING (coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());

ALTER TABLE athlete_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY athlete_invites_tenant ON athlete_invites
  USING (coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());

ALTER TABLE exercises ENABLE ROW LEVEL SECURITY;
CREATE POLICY exercises_tenant ON exercises
  USING (owner_coach_id IS NULL OR owner_coach_id = current_coach_id())
  WITH CHECK (owner_coach_id IS NULL OR owner_coach_id = current_coach_id());

ALTER TABLE plan_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY plan_templates_tenant ON plan_templates
  USING (coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());

ALTER TABLE assigned_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY assigned_plans_tenant ON assigned_plans
  USING (coach_id IS NULL OR coach_id = current_coach_id())
  WITH CHECK (coach_id IS NULL OR coach_id = current_coach_id());
