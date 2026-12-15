-- Landing page leads have no tenant: the public form writes them and only the
-- owner reads them. The restricted role may only insert; the 24 h duplicate
-- check goes through lead_recently_received, so it never reads the table.
-- The owner (the migration role) keeps select and update for operations and
-- soft delete, since FORCE RLS binds it too.
-- Down: DROP POLICY leads_owner_update ON leads; DROP POLICY leads_owner_read ON leads;
-- DROP POLICY leads_insert ON leads; DROP FUNCTION lead_recently_received(text);
-- ALTER TABLE leads NO FORCE ROW LEVEL SECURITY; ALTER TABLE leads DISABLE ROW LEVEL SECURITY;
-- GRANT SELECT, UPDATE, DELETE ON leads TO ironforge_app;
REVOKE SELECT, UPDATE, DELETE ON leads FROM ironforge_app;
--> statement-breakpoint
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE leads FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY leads_insert ON leads FOR INSERT TO ironforge_app WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY leads_owner_read ON leads FOR SELECT TO CURRENT_USER USING (true);
--> statement-breakpoint
CREATE POLICY leads_owner_update ON leads FOR UPDATE TO CURRENT_USER USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION lead_recently_received(p_email text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM leads
    WHERE email = lower(p_email)
      AND created_at > now() - interval '24 hours'
      AND deleted_at IS NULL
  );
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION lead_recently_received(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION lead_recently_received(text) TO ironforge_app;
