-- Diet templates and assigned diets are owned outright by the coach, same
-- shape as notifications: coach_id = current_coach_id() with no relation
-- lookup needed. Forced now so both tables are already correct once the app
-- stops connecting as the table owner.

ALTER TABLE diet_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE diet_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY diet_templates_tenant ON diet_templates
  USING (coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());

ALTER TABLE assigned_diets ENABLE ROW LEVEL SECURITY;
ALTER TABLE assigned_diets FORCE ROW LEVEL SECURITY;
CREATE POLICY assigned_diets_tenant ON assigned_diets
  USING (coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());
