# ironforge-api

Shared backend of the IronForge platform: serves the trainer panel (`../ironforge-web`) and the student app (`../ironforge-app`) through the contract it generates, `docs/openapi.json`. Global rules in `~/.claude/CLAUDE.md` and platform rules in `../CLAUDE.md` apply; this file holds only the delta.

## Card flow (one card per session)

1. `santi issues move IRON-<n> --status "In Progress"`; branch `feat|fix|chore/IRON-<n>-<summary>` from an updated `developer`.
2. Spec: `architect` writes `docs/specs/cards/IRON-<n>.md` (skip for a fix under ~50 lines with an obvious test).
3. Build: `backend` implements with TDD; the prompt names the spec and the module to copy.
4. Review: `qa` for auth, tenancy, Pix or billing, health data, migrations, contract changes or diffs over ~200 lines.
5. Gate, merge `--no-ff` to `developer`, push; card Done with what shipped, deviations and follow-ups.

## Architecture: vertical slices

```
src/modules/<domain>/   route.ts · service.ts · repository.ts · schema.ts
src/shared/             config · db (client + schema) · auth · tenancy · http · domain
```

- `route.ts` maps HTTP and declares the zod schemas that generate OpenAPI. `service.ts` holds rules and never imports Fastify. `repository.ts` is the only place Drizzle appears. A service never imports another module's repository; it calls that module's service.
- New routes register in `src/modules/index.ts`, the only registrar.
- Tenancy: every coach-scoped operation runs in `withTenant(db, coachId, tx => ...)`, which opens a transaction and sets `app.current_coach_id` with `set_config(..., true)` (transaction-local, safe behind PgBouncer). The repository also filters by `coachId`; RLS is the safety net, not the mechanism.

## Sources of truth

- `docs/specs/backend-foundation.md` (architecture and P0 modules), `docs/specs/cards/IRON-<n>.md` (per card), `docs/openapi.json` (generated contract), ADRs in `../ironforge-web/docs/adr/`, canonical model in `../ironforge-app/docs/07-data-model-v2.md`, deploy in `docs/deploy.md`.

## Commands and gate

- `npm run dev` · `npm run typecheck` · `npm run lint` · `npm run test` · `npm run test:coverage`
- `docker compose up -d` (Postgres, OrbStack) · `npm run db:generate` · `npm run db:migrate` · `npm run db:seed` · `npm run db:seed:demo` · `npm run openapi:generate`
- Gate before merge: typecheck, lint, `test:coverage` at or above 90% on the four metrics, `docs/openapi.json` regenerated when a route changed.
- Swagger UI at `http://localhost:3333/docs` outside production.

## Agents

`architect` (spec, opus) · `backend` (implementation, opus) · `qa` (adversarial review, opus). Training domain, product and UX agents live in `../ironforge-web/.claude/agents/`; from the parent session they are `web-coach`, `web-product`, `web-ux`.
