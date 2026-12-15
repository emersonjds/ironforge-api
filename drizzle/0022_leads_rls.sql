-- Landing page leads have no tenant: the public form writes them and only the
-- owner reads them. The restricted role may insert, and select the last 24 h
-- for the duplicate check; it can never change or remove a lead.
-- Down: DROP POLICY leads_recent_read ON leads; DROP POLICY leads_insert ON leads;
-- ALTER TABLE leads DISABLE ROW LEVEL SECURITY; GRANT UPDATE, DELETE ON leads TO ironforge_app;
REVOKE UPDATE, DELETE ON leads FROM ironforge_app;
--> statement-breakpoint
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE leads FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY leads_insert ON leads FOR INSERT WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY leads_recent_read ON leads FOR SELECT
  USING (created_at > now() - interval '24 hours');
