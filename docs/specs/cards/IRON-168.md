# IRON-168 Exercises run inside withTenant

- `list`, `getById`, `create`, `update`, `remove` in `src/modules/exercises/service.ts` run in `withTenant(db, coachId, ...)`; an athlete or anonymous viewer reads the catalog on plain `db`.
- RLS: `exercises_tenant` (0001) shows `owner_coach_id IS NULL OR = current_coach_id()`; FORCE in 0013.
- Repository still filters by `ownerCoachId`; RLS is the safety net.
- Review fixes (IRON-170 PR): `repository.update` filters `deleted_at IS NULL` and may return no row; the service answers 404 `EXERCISE_NOT_FOUND`.
- Tests: `tests/integration/rls.test.ts` stubs unfiltered `findVisibleById`, `update`, `softDelete` and proves another coach exercise stays hidden and unchanged.
