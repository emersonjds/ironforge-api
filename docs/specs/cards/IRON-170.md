# IRON-170 Videos run inside withTenant

- Every coach-scoped path in `src/modules/videos/service.ts` (list, getById, uploads, update, remove, demo link/update/unlink, coach `listDemos`) runs in `withTenant`.
- RLS: `videos_tenant` (0004), `exercise_demos_read` (SELECT, catalog or own) and `exercise_demos_write` (own only) from 0020; FORCE in 0013.
- `completeUpload`: tx1 reads and checks ownership, the storage HEAD runs outside any transaction with a 5 s abort, tx2 confirms `where id, coach_id, status = 'pending'`; no row answers 409 `UPLOAD_NOT_PENDING`.
- `softDelete` removes only the coach's own demo links; platform links to the video survive.
- `update` skips soft-deleted rows; no row answers 404 `VIDEO_NOT_FOUND`.
- Athlete coach lookup goes through `athlete_active_coach_id(uuid)` (SECURITY DEFINER, 0020, newest active relation first), used by videos `findAthleteCoachId` and athletes `findActiveCoachId`; coach payment then reads inside the coach tenant.
- The definer function only bypasses FORCE RLS if its owner is superuser or BYPASSRLS; the deploy role must be one of those.
- Tests: `tests/integration/rls.test.ts` covers unfiltered stubs per write path, the restricted-role lookup, HEAD outside a transaction and a concurrent complete.
