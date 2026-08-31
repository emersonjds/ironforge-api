-- Notifications are owned outright by the recipient coach, same shape as
-- coach_profiles and athlete_invites in 0001: no relation lookup needed, just
-- coach_id = current_coach_id().
--
-- The policy governs the coach reading their own feed, which runs through
-- withTenant as ironforge_app. The insert is a platform write: it happens while
-- the athlete ends their session, where no coach tenant context exists, so it
-- runs on the privileged connection outside withTenant by design.

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
CREATE POLICY notifications_tenant ON notifications
  USING (coach_id = current_coach_id())
  WITH CHECK (coach_id = current_coach_id());
