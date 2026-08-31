-- Notifications are owned outright by the recipient coach, same shape as
-- coach_profiles and athlete_invites in 0001: no relation lookup needed, just
-- coach_id = current_coach_id(). FORCE is set even though the app connects as
-- the table owner and currently bypasses RLS entirely (SPA-123, open) — so the
-- day that gap closes, this table is already correct instead of silently wide
-- open, same call as 0009 made for body_measurements.

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
CREATE POLICY notifications_tenant ON notifications
  USING (coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());
