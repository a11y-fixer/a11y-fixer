# DB migrations

`../schema.sql` is the **canonical** schema. It is fully idempotent
(`create ... if not exists`, `drop policy if exists`), so one pass stands up a
fresh database — that is what [`../../PROVISIONING.md`](../../PROVISIONING.md)
runs when provisioning a new Supabase project.

The files here are the **scoped deltas actually applied to an
already-provisioned prod database**, numbered in apply order
(`NNNN_<name>.sql`). Each is a verbatim subset of `schema.sql` — never a
divergent definition — so applying every migration in order, or re-running
`schema.sql` whole, reaches the same state. Each is itself idempotent and safe to
re-run.

When you add a table/policy to `schema.sql` that needs to reach a live DB, also
add the matching `NNNN_*.sql` delta here and record the apply + verify steps in
`PROVISIONING.md`.

| Migration | Adds | Issue |
|---|---|---|
| `0001_semantic_proposals.sql` | `semantic_proposals` table + indexes + RLS member-select policy | [#98](https://github.com/a11y-fixer/a11y-fixer/issues/98) |
| `0002_api_tokens.sql` | `api_tokens` table + indexes + RLS member-select policy | [#106](https://github.com/a11y-fixer/a11y-fixer/issues/106) |
| `0003_claim_level_aaa.sql` | widen `conformance_claim.level` CHECK to allow `AAA` (below-floor 2.4.9 semantic claims) | [#154](https://github.com/a11y-fixer/a11y-fixer/issues/154) |
